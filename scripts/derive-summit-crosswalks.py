#!/usr/bin/env python3
"""県オルソで読める山頂進入部の横断歩道を本線舗装面へ投影する。"""
import argparse
import json
import subprocess
from pathlib import Path

from shapely import constrained_delaunay_triangles, union_all
from shapely.geometry import Polygon, box
from summit_ortho_trace import summit_pavement, world

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "nihondaira-world/src/summitCrosswalkData.ts"
# 2021年県オルソの切り出し画像上で読んだ位置。座標は拡大画像の画素単位。
LEFT = [(384, 194), (430, 179), (468, 400), (413, 414)]
LOWER = [(491, 405), (702, 400), (690, 468), (540, 470)]
LEFT_CENTERS = [0.071, 0.130, 0.192, 0.251, 0.314, 0.372, 0.431, 0.494,
                0.556, 0.615, 0.674, 0.736, 0.795, 0.854, 0.921]


def left_stripe(t):
    a, b, c, d = LEFT

    def edge(u):
        return [(a[i] * (1 - u) + d[i] * u, b[i] * (1 - u) + c[i] * u) for i in range(2)]

    lo, hi = edge(t - 0.016), edge(t + 0.016)
    return Polygon([world((lo[0][0], lo[1][0])), world((lo[0][1], lo[1][1])),
                    world((hi[0][1], hi[1][1])), world((hi[0][0], hi[1][0]))])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = subprocess.check_output(["node", str(ROOT / "scripts/export-summit-road-footprint.mjs"), "--crosswalk"])
    road = union_all([Polygon(t).buffer(0) for t in json.loads(raw)] + [summit_pavement()], grid_size=0.00001)
    lower = Polygon([world(p) for p in LOWER])
    stripes = [left_stripe(t) for t in LEFT_CENTERS]
    for i in range(16):
        center = 498 + 13.25 * i
        stripes.append(lower.intersection(box(*world((center - 3.5, 395)), *world((center + 3.5, 475)))))
    groups = []
    for stripe in stripes:
        clipped = stripe.intersection(road)
        triangles = []
        for tri in constrained_delaunay_triangles(clipped).geoms:
            if tri.area < 0.0001:
                continue
            triangles.append([[round(x, 4), round(z, 4)] for x, z in list(tri.exterior.coords)[:3]])
        groups.append(triangles)
    output = ("// 静岡県 VIRTUAL SHIZUOKA 2021年オルソ画像を加工。CC BY 4.0。\n"
              "// 白線の輪郭は画像からの推定。現行本線の舗装面で切り取った三角形。\n"
              "// scripts/derive-summit-crosswalks.py で再生成する。\n"
              "export const SUMMIT_CROSSWALK_TRIANGLES: readonly (readonly (readonly (readonly [number, number])[])[])[] = "
              + json.dumps(groups, separators=(",", ":")) + "\n")
    if args.check:
        if OUTPUT.read_text() != output:
            raise SystemExit("横断歩道の生成結果が一致しません")
    else:
        OUTPUT.write_text(output)
    print(f"横断歩道の白線 {len(groups)}本 / 舗装面内 {sum(map(len, groups))}三角形")


if __name__ == "__main__":
    main()
