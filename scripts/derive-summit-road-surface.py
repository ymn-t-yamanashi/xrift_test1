#!/usr/bin/env python3
"""山頂交差部の重なる道路面を平面上で統合する。Shapely 2.1以上が必要。"""
import argparse
import json
import math
import subprocess
from pathlib import Path

from shapely import constrained_delaunay_triangles, union_all
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import substring
from summit_ortho_trace import summit_pavement

ROOT = Path(__file__).resolve().parents[1]


def join_surface(polygons):
    surface = union_all(polygons, grid_size=0.000001)
    # 精度丸めで分離した微小な境界を閉じる。
    if surface.geom_type == "MultiPolygon":
        surface = surface.buffer(0.00001, join_style="mitre").buffer(-0.00001, join_style="mitre")
    return surface


def virtual_fence_paths():
    raw = json.loads(subprocess.check_output([
        "node", str(ROOT / "scripts/export-summit-road-footprint.mjs"), "--virtual-fence"
    ]))
    road = join_surface([Polygon(t[1:]) for t in raw["triangles"] if Polygon(t[1:]).area > 1e-10]
                        + [summit_pavement()])
    ring = LineString(road.buffer(2.01, quad_segs=32).exterior.coords)

    def forward(a, b):
        if b >= a:
            return list(substring(ring, a, b).coords)
        return list(substring(ring, a, ring.length).coords) + list(substring(ring, 0, b).coords)[1:]

    paths = {}
    for side, endpoints in raw["endpoints"].items():
        start, end = [ring.project(Point(p)) for p in endpoints]
        direct, reverse = forward(start, end), forward(end, start)
        path = direct if LineString(direct).length <= LineString(reverse).length else list(reversed(reverse))
        path = list(LineString(path).simplify(0.0002).coords)
        path[0], path[-1] = endpoints
        if LineString(path).distance(road) < 1.997:
            raise ValueError("仮想柵が舗装端から2m離れていません")
        paths[side] = [[round(x, 5), round(z, 5)] for x, z in path]
    return paths


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = json.loads(subprocess.check_output(["node", str(ROOT / "scripts/export-summit-road-footprint.mjs")]))
    asphalt, paint = [], []
    for material, *vertices in raw:
        polygon = Polygon(vertices)
        if polygon.area > 1e-10:
            (paint if material else asphalt).append(polygon)
    # 塗装帯も含めた外形を統合し、塗装と舗装を重複しない面に分ける。
    footprint = join_surface(asphalt + paint + [summit_pavement()])
    if footprint.geom_type != "Polygon":
        raise ValueError("山頂舗装面が連続していません")
    # 座標丸めで生じた微小な穴を埋める。
    footprint = Polygon(footprint.exterior, [ring for ring in footprint.interiors if Polygon(ring).area >= 0.01])
    marking = union_all(paint, grid_size=0.000001).intersection(footprint)
    surfaces = [footprint.difference(marking), marking]
    vertices, faces, lookup = [], [], {}

    def vertex(coord):
        key = tuple(round(v, 6) for v in coord)
        if key not in lookup:
            lookup[key] = len(vertices)
            vertices.append(key)
        return lookup[key]

    def polygons(geometry):
        if geometry.is_empty:
            return
        if geometry.geom_type == "Polygon":
            yield geometry
        elif hasattr(geometry, "geoms"):
            for part in geometry.geoms:
                yield from polygons(part)

    min_x, min_z, max_x, max_z = footprint.bounds
    for x in range(math.floor(min_x), math.ceil(max_x)):
        for z in range(math.floor(min_z), math.ceil(max_z)):
            cell = box(x, z, x + 1, z + 1)
            for material, surface in enumerate(surfaces):
                for part in polygons(surface.intersection(cell)):
                    for triangle in polygons(constrained_delaunay_triangles(part)):
                        coords = list(triangle.exterior.coords)[:3]
                        # XZ平面で時計回りにして法線を上へ向ける。
                        if (coords[1][0] - coords[0][0]) * (coords[2][1] - coords[0][1]) \
                                - (coords[1][1] - coords[0][1]) * (coords[2][0] - coords[0][0]) > 0:
                            coords.reverse()
                        ids = [vertex(p) for p in coords]
                        if len(set(ids)) == 3:
                            faces.append([*ids, material])

    boundary = footprint.boundary.simplify(0.01, preserve_topology=True)
    lines = list(boundary.geoms) if hasattr(boundary, "geoms") else [boundary]
    boundary_lines = [[[round(x, 5), round(z, 5)] for x, z in line.coords] for line in lines]
    fence_boundary = [[round(x, 5), round(z, 5)]
                      for x, z in footprint.buffer(0.35, join_style="round").simplify(0.01).exterior.coords]
    compact = lambda value: json.dumps(value, separators=(",", ":"))
    paths = virtual_fence_paths()
    output = ("// 現行本線の水平投影を統合した山頂進入部。再生成は scripts/derive-summit-road-surface.py。\n"
              + "export const SUMMIT_SURFACE_VERTICES: readonly (readonly [number, number])[] = " + compact(vertices) + "\n"
              + "export const SUMMIT_SURFACE_FACES: readonly (readonly [number, number, number, number])[] = " + compact(faces) + "\n"
              + "export const SUMMIT_SURFACE_BOUNDARY: readonly (readonly (readonly [number, number])[])[] = " + compact(boundary_lines) + "\n"
              + "export const SUMMIT_FENCE_BOUNDARY: readonly (readonly [number, number])[] = " + compact(fence_boundary) + "\n"
              + "export const SUMMIT_VIRTUAL_FENCE_PATH: readonly (readonly [number, number])[] = " + compact(paths["1"]) + "\n"
              + "export const SUMMIT_VIRTUAL_FENCE_OPPOSITE_PATH: readonly (readonly [number, number])[] = " + compact(paths["-1"]) + "\n")
    path = ROOT / "nihondaira-world/src/summitRoadSurfaceData.ts"
    if args.check:
        if path.read_text() != output:
            raise ValueError("山頂舗装面の生成結果が一致しません")
    else:
        path.write_text(output)
    print(f"山頂舗装面 {footprint.area:.2f}m² / {len(vertices)}頂点 / {len(faces)}三角形")


if __name__ == "__main__":
    main()
