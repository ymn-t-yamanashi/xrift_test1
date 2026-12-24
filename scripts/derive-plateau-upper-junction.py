#!/usr/bin/env python3
"""公開道路外形から山頂手前の交差部と衝突境界を生成する。Shapely 2が必要。"""
import argparse
import json
import subprocess
from pathlib import Path
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points, substring, unary_union

ROOT = Path(__file__).resolve().parents[1]
SOURCE_IDS = (
    "tran_d0be67ae-f8c6-4d09-9bd8-ab753dddbf8c:0",
    "tran_3106789a-ff75-4989-9c5e-c670dc611c17:0",
)
START, END = 6525, 6580
BARRIER_CLEARANCE = 2.15


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rows = json.loads(subprocess.check_output([
        "node", str(ROOT / "scripts/export-junction-reference.mjs"), "6510", "6608"
    ]))
    source = (ROOT / "nihondaira-world/src/plateauRoadAreaData.ts").read_text()
    areas = {a["id"]: a for line in source.splitlines() if line.startswith("  {")
             for a in [json.loads(line.strip().rstrip(","))]}
    intersection = unary_union([Polygon(areas[id]["rings"][0], areas[id]["rings"][1:]) for id in SOURCE_IDS])
    if intersection.geom_type != "Polygon" or not intersection.is_valid:
        raise ValueError("交差部と枝道が連続していません")

    def edge(row, side, extra=0):
        _, x, z, nx, nz, half = row
        return x + nx * (half + extra) * side, z + nz * (half + extra) * side

    station_indices = {round(row[0], 1): i for i, row in enumerate(rows)}

    def endpoint(station, side):
        row = at[station]
        i = station_indices[station]
        before, after = rows[max(0, i - 2)], rows[min(len(rows) - 1, i + 2)]
        dx, dz = after[1] - before[1], after[2] - before[2]
        length = (dx * dx + dz * dz) ** 0.5 or 1
        nx, nz = -dz / length, dx / length
        return Point(row[1] + nx * (row[5] + BARRIER_CLEARANCE) * side,
                     row[2] + nz * (row[5] + BARRIER_CLEARANCE) * side)

    main_road = Polygon([edge(r, 1) for r in rows] + [edge(r, -1) for r in reversed(rows)]).buffer(0)
    perimeter = unary_union([main_road, intersection]).buffer(BARRIER_CLEARANCE, quad_segs=8).exterior
    at = {round(r[0], 1): r for r in rows}
    paths = []
    for side in (-1, 1):
        ends = [endpoint(s, side) for s in (START, END)]
        projected = [nearest_points(perimeter, p)[0] for p in ends]
        if any(a.distance(b) > 0.08 for a, b in zip(ends, projected)):
            raise ValueError("衝突境界の接続点が本線から離れています")
        a, b = sorted(perimeter.project(p) for p in projected)
        direct = list(substring(perimeter, a, b).coords)
        wrap = list(substring(perimeter, b, perimeter.length).coords)[:-1] + list(substring(perimeter, 0, a).coords)
        # 枝道の端を回る経路と、反対側の短い経路を選ぶ。
        tip = max(intersection.exterior.coords, key=lambda p: Point(p).distance(main_road))
        path = min((direct, wrap), key=lambda p: LineString(p).distance(Point(tip))) if side == -1 else min(
            (direct, wrap), key=lambda p: LineString(p).length)
        if Point(path[0]).distance(ends[0]) > Point(path[-1]).distance(ends[0]):
            path.reverse()
        path = list(LineString(path).simplify(0.025).coords)
        path[0], path[-1] = (ends[0].x, ends[0].y), (ends[1].x, ends[1].y)
        paths.append(path)

    def coordinates(lines):
        return json.dumps([[[round(x, 3), round(z, 3)] for x, z in line] for line in lines], separators=(",", ":"))

    output = ("// 静岡市PLATEAU道路LOD1の山頂手前の交差部。出典は docs/plateau-road-areas.md。\n"
              f"export const UPPER_JUNCTION_GAP = {{ from: {START}, to: {END} }} as const\n"
              "export const UPPER_JUNCTION_RINGS = " + coordinates(
                  [list(r.coords)[:-1] for r in [intersection.exterior, *intersection.interiors]]) + " as const\n"
              "export const UPPER_JUNCTION_BARRIERS = " + coordinates(paths) + " as const\n")
    target = ROOT / "nihondaira-world/src/plateauUpperJunctionData.ts"
    if args.check:
        if target.read_text() != output:
            raise SystemExit("山頂手前の交差部が生成結果と一致しません")
    else:
        target.write_text(output)
    print(f"交差部 {intersection.area:.1f}m² / 衝突境界 {sum(map(len, paths))}点")


if __name__ == "__main__":
    main()
