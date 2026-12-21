#!/usr/bin/env python3
"""JARTIC静岡県規制データの横断歩道・最高速度候補を路線付近で照合する。"""
import argparse
import bisect
import csv
import io
import json
import math
import re
import zipfile
from pathlib import Path

from shapely.geometry import LineString, Point
from shapely.ops import nearest_points

ROOT = Path(__file__).resolve().parents[1]
COORDINATES = re.compile(r"(13[789]\.\d+)\s+(3[456]\.\d+)")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", required=True, help="JARTICの静岡県規制データZIP")
    args = parser.parse_args()
    source = (ROOT / "nihondaira-world/src/route.ts").read_text().split(
        "export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    route = [tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", source)]
    line = LineString([(p[1], p[3]) for p in route])
    distances = [0.0]
    for a, b in zip(route, route[1:]):
        distances.append(distances[-1] + math.hypot(b[1] - a[1], b[3] - a[3]))
    scale = 111320 * math.cos(math.radians(34.9812895))
    min_x, min_z, max_x, max_z = line.bounds
    result = []
    with zipfile.ZipFile(args.zip) as archive:
        name = next(n for n in archive.namelist() if n.lower().endswith(".csv"))
        with archive.open(name) as stream, io.TextIOWrapper(stream, encoding="cp932", newline="") as text:
            for row in csv.DictReader(text):
                if row["共通規制種別コード"] not in ("85", "112"):
                    continue
                coords = [((float(lon) - 138.4385976) * scale, (34.9812895 - float(lat)) * 111320)
                          for lon, lat in COORDINATES.findall(row["規制場所の経度緯度"] or "")]
                if not coords or min(p[0] for p in coords) > max_x + 30 or max(p[0] for p in coords) < min_x - 30 \
                        or min(p[1] for p in coords) > max_z + 30 or max(p[1] for p in coords) < min_z - 30:
                    continue
                feature = LineString(coords) if len(coords) > 1 else Point(coords[0])
                distance = line.distance(feature)
                if distance > 30:
                    continue
                nearest, _ = nearest_points(line, feature)
                along = line.project(nearest)
                i = min(len(route) - 2, max(0, bisect.bisect_right(distances, along) - 1))
                t = (along - distances[i]) / (distances[i + 1] - distances[i] or 1)
                station = route[i][0] + t * (route[i + 1][0] - route[i][0])
                result.append({"code": row["共通規制種別コード"], "speed": row["速度"],
                               "key": row["ユニークキー"], "distance_m": round(distance, 2),
                               "station_m": round(station, 2), "vertices": len(coords)})
    print(json.dumps(sorted(result, key=lambda item: item["station_m"]), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
