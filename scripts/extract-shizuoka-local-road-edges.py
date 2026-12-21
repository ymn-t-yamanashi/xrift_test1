#!/usr/bin/env python3
"""目視で確認した区間の白線候補を県オルソ画像から抽出する。"""
import argparse
import csv
import io
from pathlib import Path
import runpy
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
CrossSectionSampler = runpy.run_path(str(ROOT / "scripts/extract-shizuoka-road-network-edges.py"))["CrossSectionSampler"]
# 左右の探索中心は2021年オルソ画像からの概算。白線が隠れる地点は低いスコアになる。
SECTIONS = [(1296, 1334, -3.3, 3.0), (2262, 2292, -2.5, 3.9), (2970, 3016, -2.5, 3.8)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    sampler = CrossSectionSampler(args.cache)
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["station_m", "negative_m", "positive_m", "negative_score", "positive_score"])
    for first, last, negative, positive in SECTIONS:
        for half in range(first * 2, last * 2 + 1):
            station = half / 2
            rows = [[min(sampler.sample(station + delta, i / 5)) for i in range(-40, 41)]
                    for delta in (-0.4, 0, 0.4)]
            def ridge(expected):
                indices = [i for i in range(4, 77) if abs((i - 40) / 5 - expected) <= 0.65]
                scores = [(median(row[i] - (row[i - 3] + row[i + 3]) / 2 for row in rows), i) for i in indices]
                score, index = max(scores)
                return (index - 40) / 5, score
            a, qa = ridge(negative)
            b, qb = ridge(positive)
            writer.writerow([f"{station:.1f}", f"{-a:.1f}", f"{b:.1f}", f"{qa:.1f}", f"{qb:.1f}"])
    if args.check:
        if args.output.read_text() != output.getvalue():
            raise ValueError("白線候補の抽出結果が一致しません")
    else:
        args.output.write_text(output.getvalue())


if __name__ == "__main__":
    main()
