"""静岡県の道路照明灯CSVと暫定ルートの最短距離を照合する。"""

import argparse
import csv
import json
import math
import re
from pathlib import Path


def read_route(path):
    text = path.read_text(encoding="utf-8")
    points = [
        tuple(map(float, match))
        for match in re.findall(
            r"distanceMeters: ([\d.]+), latitude: ([\d.]+), longitude: ([\d.]+)",
            text,
        )
    ]
    if len(points) < 2:
        raise ValueError("ルートの座標が不足しています")
    return points


def distance_to_segment(latitude, longitude, start, end):
    # 日本平付近の局所平面近似を使う。遠方の距離は概算。
    lat_scale = 111195.0
    lon_scale = lat_scale * math.cos(math.radians(34.97))
    x, y = (longitude - start[2]) * lon_scale, (latitude - start[1]) * lat_scale
    dx, dy = (end[2] - start[2]) * lon_scale, (end[1] - start[1]) * lat_scale
    length_squared = dx * dx + dy * dy
    t = max(0.0, min(1.0, (x * dx + y * dy) / length_squared)) if length_squared else 0.0
    return math.hypot(x - t * dx, y - t * dy), start[0] + t * (end[0] - start[0])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="県公開CSVのローカルファイル")
    args = parser.parse_args()
    route = read_route(Path(__file__).resolve().parents[1] / "nihondaira-world/src/route.ts")
    raw = args.input.read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp932")
    rows = list(csv.DictReader(text.splitlines()))
    distances = []
    for row in rows:
        try:
            latitude, longitude = float(row["緯度"]), float(row["経度"])
            if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
                continue
        except (KeyError, TypeError, ValueError):
            continue
        distance, station = min(
            distance_to_segment(latitude, longitude, a, b) for a, b in zip(route, route[1:])
        )
        distances.append((distance, station, row.get("路線名", "")))
    if not distances:
        raise ValueError("有効な照明灯座標がありません")
    distance, station, road = min(distances)
    print(json.dumps({
        "rows": len(rows),
        "valid_coordinates": len(distances),
        "within_30m": sum(d <= 30 for d, _, _ in distances),
        "nearest_distance_m_approx": round(distance, 1),
        "nearest_route_station_m_approx": round(station, 1),
        "nearest_road": road,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
