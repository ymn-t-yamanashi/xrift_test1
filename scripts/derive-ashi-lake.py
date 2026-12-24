#!/usr/bin/env python3
"""国土数値情報 W09 の芦ノ湖境界と水面高を抽出する。"""
import argparse
import json
import math
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
LAT, LON = 34.9812895, 138.4385976
LON_METERS = 111320 * math.cos(math.radians(LAT))


def simplify(points, tolerance):
    if len(points) <= 2:
        return points
    a, b = points[0], points[-1]
    dx, dz = b[0] - a[0], b[1] - a[1]
    length = dx * dx + dz * dz
    def distance(p):
        t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (length or 1)))
        return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)
    i = max(range(1, len(points) - 1), key=lambda n: distance(points[n]))
    if distance(points[i]) <= tolerance:
        return [a, b]
    return simplify(points[:i + 1], tolerance)[:-1] + simplify(points[i:], tolerance)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=ROOT / "docs/data/ashi-lake-boundary.json")
    args = parser.parse_args()
    blocks = {}
    targets = {"point": '<jps:GM_Point id="p269000001">',
               "curve": '<jps:GM_Curve id="c269000001">',
               "lake": '<ksj:GC01 id="gc01_269">'}
    ends = {"point": "</jps:GM_Point>", "curve": "</jps:GM_Curve>", "lake": "</ksj:GC01>"}
    with zipfile.ZipFile(args.input) as archive, archive.open("W09-05.xml") as stream:
        active = None
        for raw in stream:
            line = raw.decode("utf-8")
            if active is None:
                active = next((key for key, marker in targets.items() if marker in line and key not in blocks), None)
                if active:
                    blocks[active] = []
            if active:
                blocks[active].append(line)
                if ends[active] in line:
                    active = None
            if len(blocks) == 3 and active is None:
                break
    if len(blocks) != 3 or "<ksj:LPN>芦ノ湖</ksj:LPN>" not in "".join(blocks["lake"]):
        raise ValueError("芦ノ湖の形状と属性を確認できません")
    height = int(re.search(r"<ksj:HOW>(\d+)</ksj:HOW>", "".join(blocks["lake"])).group(1))
    def coordinates(block):
        return [tuple(map(float, s.split())) for s in re.findall(
            r"<DirectPosition.coordinate>(.*?)</DirectPosition.coordinate>", "".join(block))]
    coords = coordinates(blocks["point"]) + coordinates(blocks["curve"])
    coords.append(coords[0])
    points = [((lon - LON) * LON_METERS, (LAT - lat) * 111320) for lat, lon in coords]
    points = [[round(x, 1), round(z, 1)] for x, z in simplify(points, 10)]
    if len(points) < 50 or not 720 <= height <= 730:
        raise ValueError("芦ノ湖の境界または水面高が不正です")
    args.output.write_text(json.dumps({"heightMeters": height, "points": points}, separators=(",", ":")) + "\n")
    print(f"芦ノ湖 {len(points)}点 / 水面標高 {height}m")


if __name__ == "__main__":
    main()
