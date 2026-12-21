#!/usr/bin/env python3
"""静岡県公開LPグリッドを道路中心線に照合する。取得は --fetch 指定時のみ。"""
import argparse
import bisect
import csv
import json
import math
from pathlib import Path
import re
import tempfile
import urllib.error
import urllib.request
import zipfile

import mapbox_vector_tile
from pyproj import Transformer
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[1]
INDEX_URL = "https://gic-shizuoka.s3.ap-northeast-1.amazonaws.com/2025/Vectortile/mw/LP/merge/grid/15/{x}/{y}.pbf"
OUTPUT = ROOT / "docs/data/shizuoka-lp-grid-profile.csv"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--fetch", action="store_true", help="不足する公開データを取得する")
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "xrift-grid-cache")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--step", type=float, default=10, help="中心線の照合間隔（m）")
    args = parser.parse_args()
    if args.step <= 0 or not math.isfinite(args.step):
        parser.error("照合間隔には正の有限値を指定してください")
    args.cache.mkdir(parents=True, exist_ok=True)

    def cached(name, url):
        path = args.cache / name
        if not path.exists():
            if not args.fetch:
                raise FileNotFoundError(f"{path} がありません。取得する場合は --fetch を指定してください")
            with urllib.request.urlopen(url, timeout=60) as response:
                path.write_bytes(response.read())
        return path

    source = (ROOT / "nihondaira-world/src/route.ts").read_text(encoding="utf-8")
    route = [tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", source)]
    transform = Transformer.from_crs(4326, 6676, always_xy=True)
    scale = 111320 * math.cos(math.radians(34.9812895))
    if args.step == 10:
        route = [p for p in route if abs(p[0] / 10 - round(p[0] / 10)) <= 1e-6]
    else:
        centerline = source.split("export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
        vertices = [tuple(map(float, m)) for m in re.findall(
            r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", centerline)]
        stations = [p[0] for p in vertices]
        if len(stations) < 2 or stations != sorted(set(stations)):
            raise ValueError("道路中心線の距離順が不正です")
        route = []
        for i in range(math.ceil(stations[-1] / args.step)):
            station = i * args.step
            j = min(len(vertices) - 2, bisect.bisect_right(stations, station) - 1)
            a, b = vertices[j], vertices[j + 1]
            t = (station - a[0]) / (b[0] - a[0])
            route.append((station, a[1] + (b[1] - a[1]) * t, 0, a[3] + (b[3] - a[3]) * t))
        route.append(vertices[-1])
    indexes, groups = {}, {}
    for station, x, _height, z in route:
        lat, lon = 34.9812895 - z / 111320, 138.4385976 + x / scale
        n = 2**15
        wx = (lon + 180) / 360 * n
        wy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
        tx, ty = math.floor(wx), math.floor(wy)
        if (tx, ty) not in indexes:
            path = cached(f"index-{tx}-{ty}.pbf", INDEX_URL.format(x=tx, y=ty))
            layer = mapbox_vector_tile.decode(path.read_bytes(), default_options={"y_coord_down": True})["Grid"]
            indexes[tx, ty] = [(shape(f["geometry"]), f["properties"]) for f in layer["features"]]
        point = Point((wx - tx) * 4096, (wy - ty) * 4096)
        matches = [props for polygon, props in indexes[tx, ty] if polygon.covers(point)]
        if not matches:
            raise ValueError(f"{station}m の図郭が見つかりません")
        props = matches[0]
        east, north = transform.transform(lon, lat)
        groups.setdefault((props["MESH_NO"], props["URL"]), []).append((station, x, z, east, north))

    rows = []
    for (mesh, url), samples in groups.items():
        archive = cached(f"{mesh}.zip", url)
        # 0.5m格子の最寄り中心。各図郭のCSVを一度だけ走査する。
        keys = {(round((east - 0.25) * 2), round((north - 0.25) * 2)): []
                for _, _, _, east, north in samples}
        with zipfile.ZipFile(archive) as zip_file, zip_file.open(zip_file.namelist()[0]) as stream:
            for line in stream:
                fields = line.split(b",")
                key = (round((float(fields[1]) - 0.25) * 2), round((float(fields[2]) - 0.25) * 2))
                if key in keys:
                    keys[key].append((float(fields[1]), float(fields[2]), float(fields[3])))
        for station, x, z, east, north in samples:
            key = round((east - 0.25) * 2), round((north - 0.25) * 2)
            candidates = keys[key]
            if not candidates:
                rows.append((station, f"{x:.2f}", f"{z:.2f}", mesh, "", ""))
                continue
            e, n, elevation = min(candidates, key=lambda p: math.hypot(p[0] - east, p[1] - north))
            rows.append((station, f"{x:.2f}", f"{z:.2f}", mesh, f"{elevation:.2f}", f"{math.hypot(e-east, n-north):.3f}"))
    rows.sort()
    with args.output.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["distance_m", "world_x", "world_z", "mesh", "lp_ground_m", "grid_offset_m"])
        writer.writerows(rows)
    print(f"{len(rows)}地点 / {len(groups)}図郭を出力")


if __name__ == "__main__":
    main()
