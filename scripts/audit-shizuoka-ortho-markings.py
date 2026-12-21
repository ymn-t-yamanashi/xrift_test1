#!/usr/bin/env python3
"""静岡県のオルソ画像で路面矢羽の候補位置を再照合する。"""
import argparse
from pathlib import Path
import re

from shizuoka_ortho import OrthoSampler, ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true", help="不足する公開データを取得する")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    data = (ROOT / "nihondaira-world/src/aerialRoadMarkingsData.ts").read_text()
    marks = []
    for side, direction, entries in re.findall(r"side: (-?\d+), direction: (-?\d+), marks: \[(.*?)\] \}", data, re.S):
        marks.extend((float(s), float(shift), int(side), int(direction))
                     for s, shift in re.findall(r"\[([\d.]+), (-?[\d.]+)\]", entries))

    def brightness(station, offset):
        return min(ortho.sample(station, offset))

    scores = []
    for station, shift, side, direction in marks:
        samples = []
        for i in range(11):
            t = 0.14 + 0.072 * i
            s = station + direction * (1 - abs(2 * t - 1)) * 1.15
            offset = shift + side * (0.1 + t * 3.15)
            samples.append(brightness(s, offset) - (brightness(s - 0.6, offset) + brightness(s + 0.6, offset)) / 2)
        scores.append(sum(samples) / len(samples))
    if not scores or min(scores) < 15:
        raise SystemExit("画像との照合差が不足しています。候補位置を再確認してください")
    print(f"矢羽候補 {len(scores)}個 / 局所明度差 最小{min(scores):.1f}・中央値{sorted(scores)[len(scores)//2]:.1f}")


if __name__ == "__main__":
    main()
