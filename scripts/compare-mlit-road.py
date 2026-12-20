#!/usr/bin/env python3
"""国土数値情報の道路中心線とワールドの暫定線形を照合する。標準ライブラリのみ使用。"""
import argparse
import bisect
import collections
import csv
import json
import math
import re
import statistics
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ROUTE = ROOT / "nihondaira-world/src/route.ts"
REFERENCE = ROOT / "docs/data/mlit-road-reference.csv"
LAT, LON = 34.9812895, 138.4385976
SCALE = 111320 * math.cos(math.radians(LAT))
FIELDS = ["distance_m", "ax_m", "az_m", "bx_m", "bz_m", "width_code", "state_code"]


def route_samples():
    text = ROUTE.read_text().split("export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    points = [tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: (-?[\d.]+), y: (-?[\d.]+), z: (-?[\d.]+)", text)]
    distances = [p[0] for p in points]
    samples = []
    for distance in [*range(0, math.ceil(distances[-1]), 10), distances[-1]]:
        i = max(0, min(len(points) - 2, bisect.bisect_right(distances, distance) - 1))
        a, b = points[i], points[i + 1]
        t = (distance - a[0]) / (b[0] - a[0])
        samples.append((distance, a[1] + t * (b[1] - a[1]), a[3] + t * (b[3] - a[3]),
                        b[1] - a[1], b[3] - a[3]))
    return samples


def projection(x, z, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    return math.hypot(x - ax - t * dx, z - az - t * dz)


def aligned(dx, dz, vx, vz):
    return abs(dx * vx + dz * vz) >= math.cos(math.pi / 6) * math.hypot(dx, dz) * math.hypot(vx, vz)


def extract(archive, samples):
    # 市区町村道の通常部・橋・隧道を索引化する。交差道路は個別確認が必要。
    grid = collections.defaultdict(list)
    with zipfile.ZipFile(archive) as z:
        data = json.loads(z.read(next(n for n in z.namelist() if n.endswith(".geojson"))))
    for feature in data["features"]:
        p = feature["properties"]
        if (feature["geometry"]["type"] != "LineString" or p["N13_003"] != "3"
                or p["N13_004"] not in ("1", "2", "3") or p["N13_005"] != 0):
            continue
        for a, b in zip(feature["geometry"]["coordinates"], feature["geometry"]["coordinates"][1:]):
            if not (138.436 < a[0] < 138.471 and 34.96 < a[1] < 34.984):
                continue
            ax, az = (a[0] - LON) * SCALE, (LAT - a[1]) * 111320
            bx, bz = (b[0] - LON) * SCALE, (LAT - b[1]) * 111320
            if math.hypot(bx - ax, bz - az) < 1e-8:
                continue
            segment = (ax, az, bx, bz, p["N13_006"], p["N13_004"])
            for i in range(math.floor(min(ax, bx) / 30) - 1, math.floor(max(ax, bx) / 30) + 2):
                for j in range(math.floor(min(az, bz) / 30) - 1, math.floor(max(az, bz) / 30) + 2):
                    grid[i, j].append(segment)
    with REFERENCE.open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(FIELDS)
        for s, x, z, dx, dz in samples:
            best, nearest = 30, None
            for segment in grid[math.floor(x / 30), math.floor(z / 30)]:
                ax, az, bx, bz, _, _ = segment
                if not aligned(dx, dz, bx - ax, bz - az):
                    continue
                distance = projection(x, z, ax, az, bx, bz)
                if distance < best:
                    best, nearest = distance, segment
            if nearest:
                writer.writerow([s, *(f"{v:.3f}" for v in nearest[:4]), *nearest[4:]])
            else:
                writer.writerow([s, "", "", "", "", "", ""])


def check(samples):
    with REFERENCE.open(newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == len(samples), "照合地点数が変化しています"
    errors, widths, states, tunnel_stations = [], collections.Counter(), collections.Counter(), []
    for row, (s, x, z, dx, dz) in zip(rows, samples):
        assert abs(float(row["distance_m"]) - s) < 0.001, "照合距離が変化しています"
        if not row["width_code"]:
            continue
        ax, az, bx, bz = (float(row[k]) for k in FIELDS[1:5])
        assert aligned(dx, dz, bx - ax, bz - az), f"線形の向きが変化しています {s}m"
        errors.append(projection(x, z, ax, az, bx, bz))
        widths[row["width_code"]] += 1
        states[row["state_code"]] += 1
        if row["state_code"] == "3":
            tunnel_stations.append(s)
    assert len(errors) >= len(samples) * 0.97, "照合できた地点が不足しています"
    errors.sort()
    median = statistics.median(errors)
    p95 = errors[round((len(errors) - 1) * 0.95)]
    assert median < 2 and p95 < 10, "公開線形との差が増えています"
    tunnel = ROUTE.read_text().split("export const TUNNEL = {")[1].split("} as const")[0]
    start = float(re.search(r"fromMeters: ([\d.]+)", tunnel)[1])
    end = float(re.search(r"toMeters: ([\d.]+)", tunnel)[1])
    assert tunnel_stations and abs(tunnel_stations[0] - start) <= 20 and abs(tunnel_stations[-1] - end) <= 20, "隧道の位置を再確認してください"
    print(f"国土数値情報照合成功: {len(errors)}/{len(samples)}地点、中央値{median:.2f}m、95%点{p95:.2f}m、幅員区分{dict(widths)}、道路状態{dict(states)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, help="N13-24_5238_GEOJSON.zip から照合用CSVを再生成")
    args = parser.parse_args()
    samples = route_samples()
    if args.archive:
        extract(args.archive, samples)
    check(samples)


if __name__ == "__main__":
    main()
