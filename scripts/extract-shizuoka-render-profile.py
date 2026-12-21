#!/usr/bin/env python3
"""描画道路の中心線で県LP地表を補間する。取得済みZIPを使用する。"""
import argparse
import csv
import math
from pathlib import Path
import subprocess
import json
import zipfile

import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--phase", type=float, choices=[0, 0.5], default=0)
    args = parser.parse_args()
    lines = subprocess.check_output(["node", str(ROOT / "scripts/export-road-render-profile-stations.mjs"),
                                     str(args.phase)], text=True)
    stations = np.array([json.loads(line) for line in lines.splitlines()])
    scale = 111320 * math.cos(math.radians(34.9812895))
    transform = Transformer.from_crs(4326, 6676, always_xy=True)
    east, north = transform.transform(138.4385976 + stations[:, 1] / scale, 34.9812895 - stations[:, 2] / 111320)
    heights = np.full(len(stations), np.nan)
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
        ix, iy = np.rint((gx - left) * 2).astype(int), np.rint((gy - bottom) * 2).astype(int)
        raster[iy, ix] = np.where(gz > -1000, gz, np.nan)
        i, j = np.floor(u[inside]).astype(int), np.floor(v[inside]).astype(int)
        a, b = u[inside] - i, v[inside] - j
        heights[inside] = ((1-a)*(1-b)*raster[j, i] + a*(1-b)*raster[j, i+1]
                           + (1-a)*b*raster[j+1, i] + a*b*raster[j+1, i+1])
    with args.output.open("w", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["station_m", "world_x", "world_z", "lp_ground_m"])
        for (s, x, z), h in zip(stations, heights):
            writer.writerow([f"{s:.3f}", f"{x:.6f}", f"{z:.6f}", f"{h:.5f}" if np.isfinite(h) else ""])
    print(f"描画中心線 {len(stations)}地点 / 有効 {np.isfinite(heights).sum()}点")


if __name__ == "__main__":
    main()
