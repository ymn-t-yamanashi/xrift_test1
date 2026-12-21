#!/usr/bin/env python3
"""静岡県森林計画図と森林簿をルート周辺で照合し、集計だけを表示する。"""
import argparse
import collections
import math
import re
from pathlib import Path

import openpyxl
import pyogrio
import shapely
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", required=True, type=Path, help="静岡森林計画図の展開済みSHP")
    parser.add_argument("--ledger", required=True, type=Path, help="静岡森林簿のXLSX")
    args = parser.parse_args()
    source = (ROOT / "nihondaira-world/src/route.ts").read_text()
    section = source.split("export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    points = re.findall(r"distanceMeters: (-?[\d.]+), x: (-?[\d.]+), y: (-?[\d.]+), z: (-?[\d.]+)", section)
    if len(points) < 2:
        raise ValueError("ルートを読み取れません")
    lat, lon = 34.9812895, 138.4385976
    sx = 111320 * math.cos(math.radians(lat))
    project = Transformer.from_crs(4326, 6676, always_xy=True)
    route = shapely.LineString([
        project.transform(lon + float(x) / sx, lat - float(z) / 111320)
        for _, x, _, z in points
    ])
    info = pyogrio.read_info(args.plan)
    if info["crs"] != "EPSG:6676":
        raise ValueError("森林計画図の座標系が想定と異なります")
    _, _, geometry, fields = pyogrio.raw.read(
        args.plan, bbox=shapely.box(*route.bounds).buffer(320).bounds,
        columns=["KEY1"], encoding="cp932",
    )
    distances = shapely.distance(shapely.force_2d(shapely.from_wkb(geometry)), route)
    keys = [str(key) for key, distance in zip(fields[0], distances) if distance <= 320]
    wanted = set(keys)
    workbook = openpyxl.load_workbook(args.ledger, read_only=True, data_only=True)
    try:
        rows = workbook.active.iter_rows(values_only=True)
        header = next(rows)
        key_index, species_index = header.index("KEY1"), header.index("樹種CD")
        species = collections.defaultdict(set)
        matched_rows = 0
        for row in rows:
            key = str(row[key_index])
            if key in wanted:
                species[key].add(row[species_index])
                matched_rows += 1
    finally:
        workbook.close()
    counts = collections.Counter(next(iter(values)) for values in species.values() if len(values) == 1)
    print(f"320m以内の図形 {len(keys)}件、KEY1 {len(wanted)}件")
    print(f"ルートと交差する図形 {sum(distances == 0)}件")
    print(f"森林簿と対応 {len(species)}件、未対応 {len(wanted - species.keys())}件")
    print(f"対応する森林簿 {matched_rows}行、樹種CDが複数あるKEY1 {sum(len(v) > 1 for v in species.values())}件")
    print("樹種CD別の対応KEY1数", counts.most_common())


if __name__ == "__main__":
    main()
