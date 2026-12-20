#!/usr/bin/env python3
"""国土数値情報P11のコース周辺の停留所を抽出する。"""
import argparse
import hashlib
import io
import json
import math
from pathlib import Path
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
URL = "https://nlftp.mlit.go.jp/ksj/gml/data/P11/P11-22/P11-22_22_GML.zip"
SHA256 = "b520eeaf6be106acd2f3f9c77930fdd7b69a55f073971f177a5efcafc0df11c1"
G = "{http://schemas.opengis.net/gml/3.2.1}"
K = "{http://nlftp.mlit.go.jp/ksj/schemas/ksj-app}"
X = "{http://www.w3.org/1999/xlink}"
ORIGIN_LAT, ORIGIN_LON = 34.9812895, 138.4385976
START, END = 2283.018, 6985.531


def project(x, z, route):
    best = (math.inf, 0)
    for a, b in zip(route, route[1:]):
        dx, dz = b[1] - a[1], b[3] - a[3]
        t = max(0, min(1, ((x - a[1]) * dx + (z - a[3]) * dz) / (dx * dx + dz * dz or 1)))
        distance = math.hypot(x - a[1] - t * dx, z - a[3] - t * dz)
        if distance < best[0]:
            best = distance, a[0] + t * (b[0] - a[0])
    return best


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, help="取得済みの静岡県GML ZIP")
    parser.add_argument("--output", type=Path, default=ROOT / "nihondaira-world/src/busStopData.ts")
    args = parser.parse_args()
    if args.input:
        raw = args.input.read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=60) as response:
            raw = response.read()
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError("原典のハッシュが変わっています。版と利用条件を確認してください")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        root = ET.fromstring(archive.read("P11-22_22_GML/P11-22_22.xml"))
    points = {p.attrib[G + "id"]: tuple(map(float, p.findtext(G + "pos").split()))
              for p in root.findall(G + "Point")}
    route_source = (ROOT / "nihondaira-world/src/route.ts").read_text(encoding="utf-8")
    route = [tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", route_source)]
    if len(route) < 2:
        raise ValueError("道路中心線を読み取れません")
    stops = []
    for stop in root.findall(K + "BusStop"):
        lat, lon = points[stop.find(K + "loc").attrib[X + "href"][1:]]
        if not (34.95 < lat < 34.99 and 138.43 < lon < 138.51):
            continue
        x = (lon - ORIGIN_LON) * 111320 * math.cos(math.radians(ORIGIN_LAT))
        z = (ORIGIN_LAT - lat) * 111320
        distance, station = project(x, z, route)
        if distance <= 30 and START <= station <= END:
            stops.append(dict(id=stop.attrib[G + "id"], name=stop.findtext(K + "bsn"),
                              latitude=lat, longitude=lon, x=round(x, 2), z=round(z, 2),
                              distanceMeters=round(station, 3), lateralDistanceMeters=round(distance, 3)))
    stops.sort(key=lambda s: (s["distanceMeters"], s["id"]))
    content = "// 国土交通省 国土数値情報 P11-22_22 を加工。出典は docs/bus-stops-open-data.md。\n"
    content += "export const COURSE_BUS_STOPS = " + json.dumps(stops, ensure_ascii=False, indent=2) + " as const\n"
    args.output.write_text(content, encoding="utf-8")
    print(f"コース周辺30mの停留所 {len(stops)}件を出力")


if __name__ == "__main__":
    main()
