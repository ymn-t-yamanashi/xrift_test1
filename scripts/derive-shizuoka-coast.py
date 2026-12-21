#!/usr/bin/env python3
"""国土数値情報 N03 と既存の公開標高から南側海岸の地形面を生成する。Shapely 2.1 が必要。"""

import argparse
import json
import math
import re
import zipfile
from pathlib import Path

from shapely import constrained_delaunay_triangles, make_valid
from shapely.geometry import Point, Polygon, box, shape
from shapely.ops import transform, unary_union

ROOT = Path(__file__).resolve().parents[1]
GRID = ROOT / "nihondaira-world/src/shizuokaHorizonData.ts"
OUTPUT = ROOT / "nihondaira-world/src/shizuokaCoastData.ts"
MIN_X, MIN_Z, STEP, WIDTH, HEIGHT = -620, -2230, 20, 188, 274
START_Z = 2390
SEA_HEIGHT = -0.78
LAT, LON = 34.9812895, 138.4385976
SX = 111320 * math.cos(math.radians(LAT))
SZ = 111320


def generate(path):
    with zipfile.ZipFile(path) as archive:
        data = json.loads(archive.read("N03-20250101_22.geojson"))
    end_x, end_z = MIN_X + (WIDTH - 1) * STEP, MIN_Z + (HEIGHT - 1) * STEP
    extent = box(LON + MIN_X / SX, LAT - end_z / SZ, LON + end_x / SX, LAT - START_Z / SZ)
    parts = []
    for feature in data["features"]:
        geometry = shape(feature["geometry"])
        if geometry.intersects(extent):
            clipped = make_valid(geometry).intersection(extent)
            if not clipped.is_empty:
                parts.append(clipped)
    if not parts:
        raise ValueError("対象地域の行政区域がありません")
    land = transform(lambda x, y, z=None: ((x - LON) * SX, (LAT - y) * SZ), unary_union(parts))
    boundary = land.boundary
    source = GRID.read_text().split("new Int16Array([", 1)[1].split("])", 1)[0]
    heights = list(map(int, re.findall(r"-?\d+", source)))
    if len(heights) != WIDTH * HEIGHT:
        raise ValueError("標高格子の寸法が不正です")

    def height(i, j):
        value = heights[j * WIDTH + i]
        return SEA_HEIGHT if value == -32768 else value / 10

    vertices, indices, lookup = [], [], {}

    def polygons(geometry):
        if geometry.geom_type == "Polygon":
            if geometry.area > 1e-7:
                yield geometry
        elif hasattr(geometry, "geoms"):
            for child in geometry.geoms:
                yield from polygons(child)

    def add_vertex(x, z, corners):
        # 海岸線は海面へ接続する。北端の継ぎ目では既存格子の高さを維持する。
        edge = abs(x - MIN_X) < 1e-5 or abs(x - end_x) < 1e-5 or abs(z - end_z) < 1e-5
        shore = not edge and z > START_Z + 1e-5 and boundary.distance(Point(x, z)) < 1e-5
        (a, b, c) = corners
        det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (z - c[1])) / det
        v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (z - c[1])) / det
        h = SEA_HEIGHT if shore else u * a[2] + v * b[2] + (1 - u - v) * c[2]
        if z > START_Z + 1e-5:
            h = max(SEA_HEIGHT, h)
        key = (round(x, 3), round(z, 3))
        if key not in lookup:
            lookup[key] = len(vertices) // 3
            vertices.extend((key[0], key[1], round(h, 4)))
        return lookup[key]

    start_row = (START_Z - MIN_Z) // STEP
    for j in range(start_row, HEIGHT - 1):
        z = MIN_Z + j * STEP
        for i in range(WIDTH - 1):
            x = MIN_X + i * STEP
            a = (x, z, height(i, j))
            b = (x + STEP, z, height(i + 1, j))
            c = (x, z + STEP, height(i, j + 1))
            d = (x + STEP, z + STEP, height(i + 1, j + 1))
            for corners in ((a, c, d), (a, d, b)):
                triangle = Polygon([(p[0], p[1]) for p in corners])
                clipped = land.intersection(triangle)
                for polygon in polygons(clipped):
                    for face in polygons(constrained_delaunay_triangles(polygon)):
                        points = list(face.exterior.coords)[:3]
                        # XZ 平面で時計回りにして上向きの面を作る。
                        (ax, az), (bx, bz), (cx, cz) = points
                        if (bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0:
                            points.reverse()
                        face_indices = [add_vertex(px, pz, corners) for px, pz in points]
                        if len(set(face_indices)) == 3:
                            indices.extend(face_indices)
    return vertices, indices


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="N03-20250101_22_GML.zip")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    vertices, indices = generate(args.input)
    rows = [",".join(map(str, vertices[i:i + 3])) for i in range(0, len(vertices), 3)]
    faces = [",".join(map(str, indices[i:i + 3])) for i in range(0, len(indices), 3)]
    content = ("// 国土交通省 国土数値情報 N03 2025年・静岡県。CC BY 4.0。標高は既存の公開格子。\n"
               "// 海岸線で切り抜いた X, Z, 標高(m)。出典と加工は docs/shizuoka-open-elevation.md。\n"
               f"export const COAST_START_Z = {START_Z}\n"
               "export const COAST_VERTICES = new Float64Array([\n" + ",\n".join(rows) + "\n])\n"
               "export const COAST_INDICES = new Uint32Array([\n" + ",\n".join(faces) + "\n])\n")
    if args.check:
        if args.output.read_text() != content:
            raise SystemExit("海岸地形データが生成結果と一致しません")
    else:
        args.output.write_text(content)
    print(f"海岸地形 {len(vertices) // 3}頂点 / {len(indices) // 3}面")


if __name__ == "__main__":
    main()
