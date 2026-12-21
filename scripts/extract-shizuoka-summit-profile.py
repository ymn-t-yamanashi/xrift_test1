#!/usr/bin/env python3
"""描画道路の山頂入口付近を県LP地表格子と照合する。取得済みZIPを使用する。"""
import argparse
import csv
import io
import json
import math
from pathlib import Path
import subprocess
import zipfile

from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "docs/data/shizuoka-summit-render-profile.csv"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    lines = subprocess.check_output(["node", str(ROOT / "scripts/export-summit-profile-stations.mjs")], text=True)
    transform = Transformer.from_crs(4326, 6676, always_xy=True)
    scale = 111320 * math.cos(math.radians(34.9812895))
    samples, needed = [], set()
    for line in lines.splitlines():
        s, x, z = json.loads(line)
        east, north = transform.transform(138.4385976 + x / scale, 34.9812895 - z / 111320)
        u, v = (east - 0.25) * 2, (north - 0.25) * 2
        i, j = math.floor(u), math.floor(v)
        samples.append((s, x, z, i, j, u - i, v - j))
        needed.update((i + a, j + b) for a in (0, 1) for b in (0, 1))
    grid = {}
    for path in sorted(args.cache.glob("*.zip")):
        with zipfile.ZipFile(path) as archive, archive.open(archive.namelist()[0]) as stream:
            for line in stream:
                fields = line.split(b",")
                key = round((float(fields[1]) - 0.25) * 2), round((float(fields[2]) - 0.25) * 2)
                if key in needed:
                    grid[key] = float(fields[3])
    if needed - grid.keys():
        raise ValueError("照合に必要なLP格子が不足しています")
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["station_m", "world_x", "world_z", "lp_ground_m"])
    for s, x, z, i, j, a, b in samples:
        h = ((1-a)*(1-b)*grid[i,j] + a*(1-b)*grid[i+1,j]
             + (1-a)*b*grid[i,j+1] + a*b*grid[i+1,j+1])
        writer.writerow([f"{s:.3f}", f"{x:.6f}", f"{z:.6f}", f"{h:.5f}"])
    if args.check:
        if OUTPUT.read_text() != output.getvalue():
            raise ValueError("山頂の公開地表照合結果が一致しません")
    else:
        OUTPUT.write_text(output.getvalue())
    print(f"山頂の公開地表照合 {len(samples)}点")


if __name__ == "__main__":
    main()
