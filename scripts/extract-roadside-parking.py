#!/usr/bin/env python3
"""OSMの山頂付近の駐車場外形をワールド座標へ変換する。"""
import argparse
import math
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WAY_ID = "428695747"
URL = f"https://api.openstreetmap.org/api/0.6/way/{WAY_ID}/full"
LAT, LON = 34.9812895, 138.4385976
SCALE = 111320 * math.cos(math.radians(LAT))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, help="取得済みのOSM XML")
    parser.add_argument("--output", type=Path, default=ROOT / "nihondaira-world/src/roadsideParkingData.ts")
    args = parser.parse_args()
    if args.input:
        raw = args.input.read_bytes()
    else:
        request = urllib.request.Request(URL, headers={"User-Agent": "NihondairaWorldResearch/1.0"})
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
    root = ET.fromstring(raw)
    nodes = {node.get("id"): ((float(node.get("lon")) - LON) * SCALE,
                              (LAT - float(node.get("lat"))) * 111320)
             for node in root.findall("node")}
    way = root.find(f"way[@id='{WAY_ID}']")
    if way is None or not any(t.get("k") == "amenity" and t.get("v") == "parking" for t in way.findall("tag")):
        raise ValueError("対象の駐車場外形がありません")
    refs = [node.get("ref") for node in way.findall("nd")]
    if len(refs) < 4 or refs[0] != refs[-1]:
        raise ValueError("閉じた外形が必要です")
    points = [nodes[ref] for ref in refs[:-1]]
    content = ("// OpenStreetMap contributors / ODbL 1.0。外形をワールド座標へ加工。\n"
               f"// https://www.openstreetmap.org/way/{WAY_ID}\n"
               "export const ROADSIDE_PARKING_OUTLINE = [\n"
               + "".join(f"  [{x:.2f}, {z:.2f}],\n" for x, z in points)
               + "] as const\n")
    args.output.write_text(content, encoding="utf-8")
    print(f"駐車場外形 {len(points)}点を出力")


if __name__ == "__main__":
    main()
