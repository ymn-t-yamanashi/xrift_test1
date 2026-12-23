#!/usr/bin/env python3
"""描画道路の横断方向で県LP地表格子を補間する。取得済みZIPのみを使用する。"""
import argparse
import csv
import json
import math
from pathlib import Path
import subprocess
import zipfile

import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
OFFSETS = [-2.5, -2, -1.5, -1, 0, 1, 1.5, 2, 2.5]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--phase", type=float, choices=[0, 2.5], default=0)
    parser.add_argument("--from-station", type=float, default=0)
    parser.add_argument("--to-station", type=float, default=float("inf"))
    args = parser.parse_args()
    lines = subprocess.check_output(["node", str(ROOT / "scripts/export-road-crossfall-stations.mjs"), str(args.phase)], text=True)
    stations = np.array([json.loads(line) for line in lines.splitlines()])
    stations = stations[(stations[:, 0] >= args.from_station) & (stations[:, 0] <= args.to_station)]
    if not len(stations):
        raise SystemExit("指定範囲に横断断面がありません")
    offsets = np.array(OFFSETS)
    x = (stations[:, 1, None] + stations[:, 3, None] * offsets).ravel()
    z = (stations[:, 2, None] + stations[:, 4, None] * offsets).ravel()
    scale = 111320 * math.cos(math.radians(34.9812895))
    transform = Transformer.from_crs(4326, 6676, always_xy=True)
    east, north = transform.transform(138.4385976 + x / scale, 34.9812895 - z / 111320)
    heights = np.full(len(x), np.nan)
    for path in sorted(args.cache.glob("*.zip")):
        with zipfile.ZipFile(path) as archive:
            name = next(n for n in archive.namelist() if n.lower().endswith(".txt"))
            raw = archive.read(name)
        grid = np.fromstring(raw.replace(b"\r\n", b",").rstrip(b","), sep=",").reshape(-1, 5)
        gx, gy, gz = grid[:, 1], grid[:, 2], grid[:, 3]
        left, bottom = gx.min(), gy.min()
        width, height = round((gx.max() - left) * 2) + 1, round((gy.max() - bottom) * 2) + 1
        u, v = (east - left) * 2, (north - bottom) * 2
        inside = (u >= 0) & (v >= 0) & (u < width - 1) & (v < height - 1) & np.isnan(heights)
        if not inside.any():
            continue
        raster = np.full((height, width), np.nan)
        ix = np.rint((gx - left) * 2).astype(int)
        iy = np.rint((gy - bottom) * 2).astype(int)
        raster[iy, ix] = np.where(gz > -1000, gz, np.nan)
        i, j = np.floor(u[inside]).astype(int), np.floor(v[inside]).astype(int)
        a, b = u[inside] - i, v[inside] - j
        values = ((1 - a) * (1 - b) * raster[j, i] + a * (1 - b) * raster[j, i + 1]
                  + (1 - a) * b * raster[j + 1, i] + a * b * raster[j + 1, i + 1])
        heights[inside] = values
    heights = heights.reshape(len(stations), len(offsets))
    with args.output.open("w", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["station_m", *OFFSETS])
        for station, values in zip(stations[:, 0], heights):
            writer.writerow([f"{station:.1f}", *(f"{v:.3f}" if np.isfinite(v) else "" for v in values)])
    print(f"横断 {len(stations)}断面 / {np.isfinite(heights).sum()}点")


if __name__ == "__main__":
    main()
