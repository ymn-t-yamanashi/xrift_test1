#!/usr/bin/env python3
"""PLATEAU道路外形と現行本線から舞台芸術公園付近の進入部を生成する。Shapely 2が必要。"""
import argparse
import json
import subprocess
from pathlib import Path
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points, substring, unary_union

ROOT = Path(__file__).resolve().parents[1]
SOURCE_IDS = ("tran_5b603f3a-b2eb-4066-acb0-74ca4cefb3f5:0", "tran_71f1503f-ffae-4bed-b878-6637e377b957:0")
GAP_START, GAP_END = 1174, 1217


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rows = json.loads(subprocess.check_output(["node", str(ROOT / "scripts/export-junction-reference.mjs")]))
    data = (ROOT / "nihondaira-world/src/plateauRoadAreaData.ts").read_text().splitlines()
    areas = [json.loads(line.strip().rstrip(",")) for line in data if line.startswith("  {")]
    source = [Polygon(a["rings"][0], a["rings"][1:]) for a in areas if a["id"] in SOURCE_IDS]
    if len(source) != len(SOURCE_IDS):
        raise ValueError("対象道路面がありません")
    main_road = Polygon([(x + nx * h, z + nz * h) for _, x, z, nx, nz, h in rows]
                        + [(x - nx * h, z - nz * h) for _, x, z, nx, nz, h in reversed(rows)]).buffer(0)
    # 本線との接合に10cmの重なりを残す。対向側の細い差分は進入部に含めない。
    difference = unary_union(source).difference(main_road.buffer(-0.1))
    parts = list(difference.geoms) if hasattr(difference, "geoms") else [difference]
    branch = max(parts, key=lambda p: p.area).simplify(0.02, preserve_topology=True)
    perimeter = unary_union([main_road, branch]).buffer(2, join_style="round").exterior
    row_by_station = {round(r[0], 1): r for r in rows}

    def cross(station, offset):
        _, x, z, nx, nz, half = row_by_station[station]
        return Point(x - nx * (half + offset), z - nz * (half + offset))

    endpoints = [nearest_points(perimeter, cross(s, 2))[0] for s in (GAP_START, GAP_END)]
    distances = [perimeter.project(p) for p in endpoints]
    lo, hi = sorted(distances)
    a = list(substring(perimeter, lo, hi).coords)
    b = list(substring(perimeter, hi, perimeter.length).coords)[:-1] + list(substring(perimeter, 0, lo).coords)
    # 公園側の道路を回る側の境界を選ぶ。
    arc = min((a, b), key=lambda coords: LineString(coords).distance(Point(860, 300)))
    if Point(arc[0]).distance(endpoints[0]) > Point(arc[-1]).distance(endpoints[0]):
        arc.reverse()
    line = LineString(arc).simplify(0.03, preserve_topology=False)
    points = [cross(GAP_START, 0.35), *[Point(p) for p in line.coords], cross(GAP_END, 0.35)]

    def coords(ring):
        return [[round(x, 3), round(z, 3)] for x, z in list(ring.coords)[:-1]]

    result = ("// PLATEAU道路区域と本線から生成。出典・再生成方法は docs/plateau-junction.md。\n"
              + f"export const JUNCTION_GAP = {{ from: {GAP_START}, to: {GAP_END}, side: -1 }} as const\n"
              + "export const JUNCTION_RINGS = "
              + json.dumps([coords(branch.exterior), *[coords(r) for r in branch.interiors]], separators=(",", ":"))
              + " as const\nexport const JUNCTION_BARRIER = "
              + json.dumps([[round(p.x, 3), round(p.y, 3)] for p in points], separators=(",", ":"))
              + " as const\n")
    target = ROOT / "nihondaira-world/src/plateauJunctionData.ts"
    if args.check:
        if target.read_text() != result:
            raise SystemExit("進入部の生成結果が一致しません")
    else:
        target.write_text(result)
    print(f"進入部 {branch.area:.1f}m² / 仮想柵 {len(points)}点")


if __name__ == "__main__":
    main()
