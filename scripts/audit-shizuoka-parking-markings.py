#!/usr/bin/env python3
"""静岡県の公開オルソ画像で山頂付近の駐車区画線を再照合する。"""
import argparse
from pathlib import Path
from statistics import mean, median

from shizuoka_ortho import OrthoSampler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)

    def brightness(station, offset):
        return min(ortho.sample(station, offset))

    def baseline(station):
        return 15.6 - (station - 6556.6) * 1.4 / 27.4

    dividers, back = [], []
    for i in range(12):
        station = 6556.6 + 2.49 * i
        values = []
        for step in range(9):
            offset = baseline(station) - 0.7 - step * 0.35
            values.append(brightness(station, offset)
                          - (brightness(station - 0.6, offset) + brightness(station + 0.6, offset)) / 2)
        dividers.append(mean(values))
    for i in range(11):
        station = 6556.6 + 2.49 * (i + 0.5)
        offset = baseline(station)
        back.append(brightness(station, offset)
                    - (brightness(station, offset - 0.6) + brightness(station, offset + 0.6)) / 2)
    if median(dividers) < 30 or median(back) < 30:
        raise SystemExit("公開画像上の区画線の明度差が不足しています")
    print(f"区画線12本の明度差中央値 {median(dividers):.1f} / 後端線11点 {median(back):.1f}")


if __name__ == "__main__":
    main()
