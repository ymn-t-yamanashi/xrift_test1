#!/usr/bin/env python3
"""静岡県の森林計画図と森林簿から単一樹種がアカマツの区画を抽出する。"""
import argparse
import collections
import json
import math
from pathlib import Path

import numpy as np
import openpyxl
import pyogrio
import shapely
from pyproj import Transformer
from shapely.ops import transform

ROOT = Path(__file__).resolve().parents[1]
LAT, LON = 34.9812895, 138.4385976
SCALE = 111320 * math.cos(math.radians(LAT))


def polygons(geometry):
    if geometry.geom_type == "Polygon":
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygons(part)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", type=Path, required=True)
    parser.add_argument("--ledger", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=ROOT / "nihondaira-world/src/shizuokaPineData.ts")
    args = parser.parse_args()
    if pyogrio.read_info(args.plan)["crs"] != "EPSG:6676":
        raise ValueError("森林計画図の座標系が想定と異なります")
    forward = Transformer.from_crs(4326, 6676, always_xy=True)
    reverse = Transformer.from_crs(6676, 4326, always_xy=True)

    def to_world(x, y, z=None):
        lon, lat = reverse.transform(x, y)
        return (np.asarray(lon) - LON) * SCALE, (LAT - np.asarray(lat)) * 111320

    corners = [forward.transform(LON + x / SCALE, LAT - z / 111320)
               for x in (-140, 2640) for z in (-220, 2060)]
    bounds = shapely.MultiPoint(corners).envelope
    _, _, geometry, fields = pyogrio.raw.read(
        args.plan, bbox=bounds.bounds, columns=["KEY1"], encoding="cp932")
    keys = [str(k) for k in fields[0]]
    wanted = set(keys)
    species = collections.defaultdict(set)
    workbook = openpyxl.load_workbook(args.ledger, read_only=True, data_only=True)
    try:
        rows = workbook.active.iter_rows(values_only=True)
        header = next(rows)
        ki, si = header.index("KEY1"), header.index("樹種CD")
        for row in rows:
            key = str(row[ki])
            if key in wanted:
                species[key].add(row[si])
    finally:
        workbook.close()

    result = []
    for key, raw in zip(keys, geometry):
        if species[key] != {4}:
            continue
        shape = shapely.make_valid(shapely.force_2d(shapely.from_wkb(raw))).intersection(bounds)
        for part in polygons(transform(to_world, shape).simplify(1, preserve_topology=True)):
            if part.area < 25:
                continue
            rings = [[[round(x, 1), round(z, 1)] for x, z in ring.coords]
                     for ring in [part.exterior, *part.interiors]]
            result.append(rings)
    args.output.write_text(
        "// 静岡県 令和8年度森林計画図・森林簿を加工（CC BY）。\n"
        "// scripts/extract-shizuoka-pine-stands.py で生成。座標はX・Z、単位m。\n"
        "export const SHIZUOKA_PINE_STANDS: readonly (readonly (readonly (readonly [number, number])[])[])[] = [\n"
        + "".join("  " + json.dumps(r, separators=(",", ":")) + ",\n" for r in result)
        + "]\n")
    print(f"アカマツ区画の図形 {len(result)}件を出力")


if __name__ == "__main__":
    main()
