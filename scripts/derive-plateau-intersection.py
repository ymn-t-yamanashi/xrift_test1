#!/usr/bin/env python3
"""PLATEAUの交差部外形と本線から、舗装と仮想柵の経路を生成する。Shapely 2が必要。"""
import argparse
import json
import subprocess
from pathlib import Path
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points, substring, unary_union

ROOT = Path(__file__).resolve().parents[1]
SOURCE_ID = "tran_c9a83ea6-51a9-452a-833c-9e9420cd0e23:0"
BRANCH_ID = "tran_71edd0bc-17d4-476f-837d-37bc514c49ec:0"
START, END = 4320, 4360


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rows = json.loads(subprocess.check_output([
        "node", str(ROOT / "scripts/export-junction-reference.mjs"), "4310", "4370"
    ]))
    source = (ROOT / "nihondaira-world/src/plateauRoadAreaData.ts").read_text()
    areas = [json.loads(line.strip().rstrip(",")) for line in source.splitlines() if line.startswith("  {")]
    selected = [next(a for a in areas if a["id"] == id) for id in (SOURCE_ID, BRANCH_ID)]
    center = Polygon(selected[0]["rings"][0], selected[0]["rings"][1:]).centroid
    intersection = unary_union([Polygon(a["rings"][0], a["rings"][1:]) for a in selected])
    if not intersection.is_valid:
        raise ValueError("交差部の外形が不正です")

    def edge(row, side, extra=0):
        _, x, z, nx, nz, half = row
        return (x + nx * (half + extra) * side, z + nz * (half + extra) * side)

    main_road = Polygon([edge(r, 1) for r in rows] + [edge(r, -1) for r in reversed(rows)]).buffer(0)
    perimeter = unary_union([main_road, intersection]).buffer(2, quad_segs=8).exterior
    at = {round(r[0], 1): r for r in rows}
    paths = []
    for side in (-1, 1):
        ends = [Point(edge(at[s], side, 2)) for s in (START, END)]
        projected = [nearest_points(perimeter, p)[0] for p in ends]
        if any(a.distance(b) > 0.08 for a, b in zip(ends, projected)):
            raise ValueError("仮想柵の接続点が区域境界から離れています")
        a, b = sorted(perimeter.project(p) for p in projected)
        direct = list(substring(perimeter, a, b).coords)
        wrap = list(substring(perimeter, b, perimeter.length).coords)[:-1] + list(substring(perimeter, 0, a).coords)
        if side == -1:
            # 接続する枝道の先端を回る境界を選ぶ。
            path = min((direct, wrap), key=lambda p: LineString(p).distance(Point(1727, 1403)))
        else:
            path = min((direct, wrap), key=lambda p: LineString(p).length)
        if Point(path[0]).distance(ends[0]) > Point(path[-1]).distance(ends[0]):
            path.reverse()
        path = list(LineString(path).simplify(0.025).coords)
        path[0], path[-1] = (ends[0].x, ends[0].y), (ends[1].x, ends[1].y)
        paths.append([[round(x, 3), round(z, 3)] for x, z in path])

    output = ("// 静岡市PLATEAU道路LOD1の交差部。出典は docs/plateau-road-areas.md。\n"
              + f"export const PLATEAU_INTERSECTION_GAP = {{ from: {START}, to: {END} }} as const\n"
              + f"export const PLATEAU_INTERSECTION_CENTER = [{center.x:.3f},{center.y:.3f}] as const\n"
              + "export const PLATEAU_INTERSECTION_RINGS = "
              + json.dumps([[[round(x, 3), round(z, 3)] for x, z in list(r.coords)[:-1]]
                            for r in [intersection.exterior, *intersection.interiors]], separators=(",", ":")) + " as const\n"
              + "export const PLATEAU_INTERSECTION_BARRIERS = "
              + json.dumps(paths, separators=(",", ":")) + " as const\n")
    target = ROOT / "nihondaira-world/src/plateauIntersectionData.ts"
    if args.check:
        if target.read_text() != output:
            raise SystemExit("交差部の生成結果が一致しません")
    else:
        target.write_text(output)
    print(f"交差部 {intersection.area:.1f}m² / 仮想柵 {sum(map(len, paths))}点")


if __name__ == "__main__":
    main()
