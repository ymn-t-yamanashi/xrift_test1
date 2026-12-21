#!/usr/bin/env python3
"""公開オルソ画像上で道路外側の白線候補を再照合する。"""
import argparse
import csv
from pathlib import Path
from statistics import median

from shizuoka_ortho import OrthoSampler, ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true", help="不足する公開データを取得する")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    with (ROOT / "docs/data/shizuoka-ortho-road-widths.csv").open() as stream:
        rows = list(csv.DictReader(stream))
    responses = []
    for row in rows:
        station = float(row["station_m"])
        edges = [-float(row["negative_m"]), float(row["positive_m"])]
        for offset in edges:
            contrast = []
            for step in range(-6, 7):
                s = station + step * 0.2
                core = min(ortho.sample(s, offset))
                inner = min(ortho.sample(s, offset - 0.6))
                outer = min(ortho.sample(s, offset + 0.6))
                contrast.append(max(-30, min(90, core - (inner + outer) / 2)))
            responses.append(sum(contrast) / len(contrast))
    if len(rows) < 50 or median(responses) < 20:
        raise SystemExit("白線候補の画像照合差が不足しています")
    print(f"外側白線候補 {len(rows)}断面 / 明度差中央値 {median(responses):.1f}")


if __name__ == "__main__":
    main()
