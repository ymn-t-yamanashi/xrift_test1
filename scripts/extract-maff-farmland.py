#!/usr/bin/env python3
"""農林水産省の筆ポリゴンからルート周辺の農地形状を抽出する。"""
import argparse
import hashlib
import json
import math
import re
from pathlib import Path

import pyogrio
import shapely
from pyproj import Transformer
from shapely.geometry import LineString, box
from shapely.ops import transform

ROOT = Path(__file__).resolve().parents[1]
LAT, LON = 34.9812895, 138.4385976
LAT_SCALE = 111320
LON_SCALE = LAT_SCALE * math.cos(math.radians(LAT))
BUFFER = 320


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="静岡県の筆ポリゴン FlatGeobuf")
    parser.add_argument("--output", type=Path, default=ROOT / "nihondaira-world/src/farmlandData.ts")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    source = (ROOT / "nihondaira-world/src/route.ts").read_text()
    section = source.split("export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    number = r"(-?[\d.]+)"
    rows = re.findall(rf"distanceMeters: {number}, x: {number}, y: {number}, z: {number}", section)
    route = LineString([(float(x), float(z)) for _, x, _, z in rows])
    if route.is_empty:
        raise ValueError("ルートを読み取れません")
    info = pyogrio.read_info(args.input)
    if info["crs"] != "EPSG:4612":
        raise ValueError("筆ポリゴンの座標系が想定と異なります")
    left, top, right, bottom = route.bounds
    to_source = Transformer.from_crs(4326, 4612, always_xy=True)
    to_world_geo = Transformer.from_crs(4612, 4326, always_xy=True)

    def world(x, y, z=None):
        lon, lat = to_world_geo.transform(x, y)
        return (lon - LON) * LON_SCALE, (LAT - lat) * LAT_SCALE

    west, south = to_source.transform(LON + (left - BUFFER) / LON_SCALE, LAT - (bottom + BUFFER) / LAT_SCALE)
    east, north = to_source.transform(LON + (right + BUFFER) / LON_SCALE, LAT - (top - BUFFER) / LAT_SCALE)
    meta, _, geometries, fields = pyogrio.raw.read(args.input, bbox=(west, south, east, north),
                                                  columns=["land_type"])
    if list(meta["fields"]) != ["land_type"]:
        raise ValueError("地目属性を読み取れません")
    corridor = route.buffer(BUFFER)
    polygons = []
    for wkb, kind in zip(geometries, fields[0]):
        if int(kind) not in (100, 200) or wkb is None:
            continue
        geometry = transform(world, shapely.from_wkb(wkb))
        if not geometry.is_valid:
            geometry = geometry.buffer(0)
        if not geometry.intersects(corridor):
            continue
        geometry = geometry.simplify(1, preserve_topology=True)
        parts = [geometry] if geometry.geom_type == "Polygon" else list(geometry.geoms)
        for part in parts:
            if part.geom_type != "Polygon" or not part.intersects(corridor):
                continue
            rings = []
            for ring in [part.exterior, *part.interiors]:
                coords = []
                for x, z in list(ring.coords)[:-1]:
                    point = [round(x * 2), round(z * 2)]
                    if not coords or coords[-1] != point:
                        coords.append(point)
                if len(coords) >= 3:
                    rings.append(coords)
            if rings:
                polygons.append([int(kind), rings])
    # 入力順に依存しない再生成を可能にする。
    polygons.sort(key=lambda p: (p[1][0][0][0], p[1][0][0][1], p[0], json.dumps(p)))
    if not polygons:
        raise ValueError("ルート周辺に農地がありません")
    digest = hashlib.file_digest(args.input.open("rb"), "sha256").hexdigest()
    result = ("// 出典 農林水産省「筆ポリゴンデータ（2026年度公開）」を加工。座標は0.5m単位。\n"
              f"// 入力 FlatGeobuf SHA-256 {digest}\n"
              "export const FARMLAND_POLYGONS: readonly (readonly [number, readonly (readonly (readonly [number, number])[])[]])[] = "
              + json.dumps(polygons, ensure_ascii=False, separators=(",", ":")) + "\n")
    if args.check:
        if args.output.read_text() != result:
            raise SystemExit("生成結果が一致しません")
    else:
        args.output.write_text(result)
    print(f"農地区画 {len(polygons)}件 / 田 {sum(p[0] == 100 for p in polygons)}件")


if __name__ == "__main__":
    main()
