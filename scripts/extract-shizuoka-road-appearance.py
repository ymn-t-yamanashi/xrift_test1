#!/usr/bin/env python3
"""県の公開オルソから道路両側の明度候補を抽出する。"""
import argparse
import csv
import io
import json
import math
from pathlib import Path
from statistics import median
import subprocess
import sys

sys.dont_write_bytecode = True
from shizuoka_ortho import OrthoSampler
from shapely.geometry import Point

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    src = OrthoSampler(args.cache, args.fetch)
    points = json.loads(subprocess.check_output(["node", "scripts/export-road-appearance-points.mjs"], cwd=ROOT))
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["station", "left", "right", "left_spread", "right_spread"])
    for station, x, z, nx, nz in points:
        offsets = [-2.3, -1.65, -1.0, 1.0, 1.65, 2.3]
        xs, zs = [x + nx * v for v in offsets], [z + nz * v for v in offsets]
        lon = [138.4385976 + v / src.scale for v in xs]
        lat = [34.9812895 - v / 111320 for v in zs]
        east, north = src.transform.transform(lon, lat)
        wx = (lon[2] + 180) / 360 * 2**15
        wy = (1 - math.asinh(math.tan(math.radians(lat[2]))) / math.pi) / 2 * 2**15
        tx, ty = math.floor(wx), math.floor(wy)
        query = Point((wx - tx) * 4096, (wy - ty) * 4096)
        nearby = sorted(((p.distance(query), props) for p, props in src.index(tx, ty)), key=lambda p: p[0])
        rgb = None
        for distance, props in nearby:
            if distance > 10:
                break
            raster, left, top = src.image(props["MESH_NO"], props["URL"])
            pixels = [(round((e - left) / 0.2), round((top - n) / 0.2)) for e, n in zip(east, north)]
            if all(0 <= c < raster.width and 0 <= r < raster.height for c, r in pixels):
                rgb = [raster.getpixel(p)[:3] for p in pixels]
                break
        if rgb is None:
            rgb = [src.sample_xy(a, b) for a, b in zip(xs, zs)]
        lum = [sum(c) / 3 for c in rgb]
        sides = [lum[:3], lum[3:]]
        writer.writerow([station, *[round(median(v), 2) for v in sides],
                         *[round(max(v) - min(v), 2) for v in sides]])
    if args.check:
        if args.output.read_text() != output.getvalue():
            raise ValueError("路面明度候補の抽出結果が一致しません")
    else:
        args.output.write_text(output.getvalue())


if __name__ == "__main__":
    main()
