#!/usr/bin/env python3
"""静岡市の施設CSVを徒歩コースと照合する。外部通信は行わない。"""

import argparse
import csv
import io
import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LAT, LON = 34.9812895, 138.4385976
LON_SCALE = 111320 * math.cos(math.radians(LAT))
START = 2283.018


def read_course():
    source = (ROOT / "nihondaira-world/src/route.ts").read_text().split(
        "export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    points = [tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", source)]
    if len(points) < 2:
        raise ValueError("道路中心線を読み取れません")
    return points


def project(latitude, longitude, points):
    x, z = (longitude - LON) * LON_SCALE, (LAT - latitude) * 111320
    best = (math.inf, 0)
    for a, b in zip(points, points[1:]):
        if b[0] < START:
            continue
        dx, dz = b[1] - a[1], b[3] - a[3]
        length_squared = dx * dx + dz * dz
        minimum = max(0, (START - a[0]) / (b[0] - a[0]))
        t = max(minimum, min(1, ((x - a[1]) * dx + (z - a[3]) * dz) / length_squared)) if length_squared else minimum
        best = min(best, (math.hypot(x - a[1] - t * dx, z - a[3] - t * dz), a[0] + t * (b[0] - a[0])))
    return best


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    args = parser.parse_args()
    raw = args.input.read_bytes()
    try:
        content = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        content = raw.decode("cp932")
    rows = list(csv.DictReader(io.StringIO(content, newline="")))
    if not rows or not {"緯度", "経度"}.issubset(rows[0]):
        raise ValueError("緯度・経度の列が必要です")
    points = read_course()
    results = []
    within_100m = 0
    for row in rows:
        try:
            lat, lon = float(row["緯度"]), float(row["経度"])
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                continue
        except (ValueError, TypeError):
            continue
        distance, station = project(lat, lon, points)
        within_100m += distance <= 100
        results.append({"name": row.get("施設名") or row.get("名称", ""), "distance_m": round(distance, 1),
                        "station_m": round(station, 1), "latitude": lat, "longitude": lon})
    results.sort(key=lambda item: item["distance_m"])
    print(json.dumps({"rows": len(rows), "valid_coordinates": len(results),
                      "within_100m": within_100m,
                      "nearest": results[:5]}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
