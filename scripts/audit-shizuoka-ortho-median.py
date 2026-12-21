#!/usr/bin/env python3
"""静岡県オルソ画像で中央二重線の候補位置を照合する。"""
import argparse
from pathlib import Path
import re
from statistics import mean, median

from shizuoka_ortho import OrthoSampler, ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--fetch", action="store_true", help="不足する公開データを取得する")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    source = (ROOT / "nihondaira-world/src/aerialRoadMedian.ts").read_text()
    profile = source.split("export const AERIAL_MEDIAN_PROFILE = [")[1].split("] as const")[0]
    knots = [tuple(map(float, m)) for m in re.findall(r"\[([\d.]+), (-?[\d.]+), ([\d.]+)\]", profile)]
    scores = []
    for station, center, width in knots:
        if width < 0.6:
            continue
        for side in (-1, 1):
            offset = center + side * width / 2
            contrast = []
            for ds in (-0.4, -0.2, 0, 0.2, 0.4):
                core = min(ortho.sample(station + ds, offset))
                flank = (min(ortho.sample(station + ds, offset - 0.5))
                         + min(ortho.sample(station + ds, offset + 0.5))) / 2
                contrast.append(core - flank)
            scores.append(mean(contrast))
    if len(scores) < 20 or median(scores) < 20:
        raise SystemExit("二重線候補の画像照合差が不足しています")
    print(f"中央二重線候補 {len(scores)}点 / 明度差中央値 {median(scores):.1f}")


if __name__ == "__main__":
    main()
