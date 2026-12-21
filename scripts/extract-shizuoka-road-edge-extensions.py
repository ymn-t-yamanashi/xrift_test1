#!/usr/bin/env python3
"""県オルソ画像から追加区間の外側白線候補を再抽出する。"""
import argparse
import csv
import io
from pathlib import Path
from statistics import median

from shizuoka_ortho import OrthoSampler, ROOT

SECTIONS = [(4175, 4205), (5820, 5855), (6480, 6505)]
OUTPUT = ROOT / "docs/data/shizuoka-ortho-road-edge-extensions.csv"
HOLDOUT = ROOT / "docs/data/shizuoka-ortho-road-edge-holdout.csv"


def detect(sampler, station):
    offsets = [i * 0.2 for i in range(-40, 41)]
    values = [[min(sampler.sample(station + d, x)) for x in offsets] for d in [-0.4, 0, 0.4]]
    scores = [median(row[i] - (row[i - 3] + row[i + 3]) / 2 for row in values)
              if 3 <= i < 78 else -100 for i in range(81)]
    peaks = [(offsets[i], scores[i]) for i in range(4, 77)
             if scores[i] >= scores[i - 1] and scores[i] > scores[i + 1] and scores[i] >= 12]
    pairs = []
    for a, sa in peaks:
        for b, sb in peaks:
            if not (-7.5 <= a <= -1.8 and 1.8 <= b <= 7.5 and 4.5 <= b - a <= 10):
                continue
            if abs((a + b) / 2) > 2:
                continue
            score = min(sa, sb) + 0.25 * (sa + sb) - abs((a + b) / 2) * 2 - abs(b - a - 6.5) * 1.1
            pairs.append((score, a, b, sa, sb))
    if not pairs:
        raise ValueError(f"{station}mで両側の候補がありません")
    _, a, b, sa, sb = max(pairs)
    return -a, b, min(sa, sb)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--holdout", action="store_true", help="幅と中心の生成に使わない中間断面を抽出する")
    args = parser.parse_args()
    sampler = OrthoSampler(args.cache, args.fetch)
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["station_m", "negative_m", "positive_m", "score"])
    for start, end in SECTIONS:
        stations = range(start, end, 5) if args.holdout else range(start, end + 1, 5)
        for station in stations:
            station += 2.5 if args.holdout else 0
            negative, positive, score = detect(sampler, station)
            if score < 40 and not args.holdout:
                raise ValueError(f"{station}mの明度差が不足しています {score}")
            writer.writerow([f"{station:.1f}", f"{negative:.1f}", f"{positive:.1f}", f"{score:.1f}"])
    destination = HOLDOUT if args.holdout else OUTPUT
    if args.check:
        if destination.read_text() != output.getvalue():
            raise ValueError("追加候補の抽出結果が一致しません")
    else:
        destination.write_text(output.getvalue())


if __name__ == "__main__":
    main()
