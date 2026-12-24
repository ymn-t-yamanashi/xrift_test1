#!/usr/bin/env python3
"""国土数値情報 N03 の行政区域から伊豆遠景の陸域格子を抽出する。"""
import argparse
import json
import math
from pathlib import Path
import zipfile

import numpy as np
from shapely import intersects_xy, make_valid
from shapely.geometry import shape, box

ROOT = Path(__file__).resolve().parents[1]
LAT, LON = 34.9812895, 138.4385976
SX = 111320 * math.cos(math.radians(LAT))
STEP = 250
MIN_X = math.ceil((138.73 - LON) * SX / STEP) * STEP
MAX_X = math.floor((139.17 - LON) * SX / STEP) * STEP
MIN_Z = math.ceil((LAT - 35.24) * 111320 / STEP) * STEP
MAX_Z = math.floor((LAT - 34.58) * 111320 / STEP) * STEP


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, required=True, help="N03 2025年の4都県ZIPの所在")
    parser.add_argument("--output", type=Path, default=ROOT / "docs/data/izu-land-mask.json")
    args = parser.parse_args()
    xs, zs = np.meshgrid(np.arange(MIN_X, MAX_X + 1, STEP), np.arange(MIN_Z, MAX_Z + 1, STEP))
    lon, lat = LON + xs / SX, LAT - zs / 111320
    mask = np.zeros(xs.shape, dtype=bool)
    extent = box(float(lon.min()), float(lat.min()), float(lon.max()), float(lat.max()))
    for code in ("22", "14", "19", "13"):
        with zipfile.ZipFile(args.directory / f"N03-20250101_{code}_GML.zip") as archive:
            data = json.loads(archive.read(f"N03-20250101_{code}.geojson"))
        for feature in data["features"]:
            geom = shape(feature["geometry"])
            if geom.is_empty or not geom.intersects(extent):
                continue
            geom = make_valid(geom).intersection(extent)
            mask |= intersects_xy(geom, lon, lat)
    runs = []
    for row in mask:
        spans, start = [], None
        for i, value in enumerate([*row, False]):
            if value and start is None:
                start = i
            if not value and start is not None:
                spans.append([start, i])
                start = None
        runs.append(spans)
    args.output.write_text(json.dumps({"minX": MIN_X, "minZ": MIN_Z, "step": STEP,
        "width": int(xs.shape[1]), "height": int(xs.shape[0]), "rows": runs}, separators=(",", ":")) + "\n")
    print(f"伊豆陸域 {int(mask.sum())}/{mask.size}格子")


if __name__ == "__main__":
    main()
