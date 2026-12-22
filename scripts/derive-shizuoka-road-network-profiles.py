#!/usr/bin/env python3
"""公開オルソの安定した白線候補から追加の道路幅・中心補正を生成する。"""
import argparse
import csv
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "docs/data/shizuoka-road-network-train.csv"
OUTPUT = ROOT / "nihondaira-world/src/observedRoadNetworkProfiles.ts"
# 中間断面と別の監査断面で照合した区間。中心の改善が不明な区間は幅だけを使う。
SECTIONS = [(25, 85, False), (1005, 1045, False), (2085, 2115, True), (2170, 2225, True),
            (4420, 4495, True), (5020, 5070, True)]
EXISTING = [(105, 205), (1960, 2045), (3610, 3690), (4160, 4220), (4275, 4385),
            (4780, 4860), (5170, 5235), (5490, 5535), (5805, 5870), (6385, 6520)]


def valid(row):
    s, a, b, q = row
    return q >= 20 and abs((b - a) / 2) <= 0.9 and abs(a + b - (6.64 if s >= 5719 else 5.64)) <= 1.2


def smooth(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    with INPUT.open() as stream:
        rows = [tuple(map(float, row.values())) for row in csv.DictReader(stream)]
    good = [r for r in rows if valid(r) and not any(a - 15 <= r[0] <= b + 15 for a, b in EXISTING)]
    # 遮蔽で断面が欠ける箇所を考慮し、前後20mの整合する候補を使う。
    stable = [r for r in good if sum(abs(s - r[0]) <= 20 and abs((b - a - r[2] + r[1]) / 2) <= 0.55
              and abs(a + b - r[1] - r[2]) <= 0.9 for s, a, b, q in good) >= 3]
    widths, centers = [], []
    for first, last, use_center in SECTIONS:
        samples = [r for r in stable if first <= r[0] <= last]
        if len(samples) < 5 or samples[0][0] != first or samples[-1][0] != last:
            raise ValueError(f"{first}mの白線候補が不足しています")
        start, end = first - 15, last + 15
        width = [(start, None)]
        center = [(start, 0)]
        for s in range(first, last + 1, 5):
            weights = [min(q, 90) * math.exp(-0.5 * ((at - s) / 8) ** 2) for at, a, b, q in samples]
            total = sum(weights)
            fade = smooth(min(s - start, end - s) / 15)
            span = sum(w * (a + b) for w, (_, a, b, _) in zip(weights, samples)) / total
            offset = sum(w * (b - a) / 2 for w, (_, a, b, _) in zip(weights, samples)) / total
            baseline = 6.64 if s >= 5719 else 5.64
            width.append((s, round(baseline + (span - baseline) * fade, 3)))
            center.append((s, round(offset * fade, 3)))
        width.append((end, None))
        center.append((end, 0))
        widths.append(width)
        if use_center:
            centers.append(center)
    def table(name, sections, nullable=True):
        value_type = "number | null" if nullable else "number"
        return (f"export const {name}: readonly (readonly (readonly [number, {value_type}])[])[] = [\n"
                + "".join("  [\n" + "".join(f"    [{s}, {'null' if v is None else v}],\n" for s, v in section)
                          + "  ],\n" for section in sections) + "]\n")
    source = ("// 静岡県2021年オルソ画像の白線候補を加工。CC BY 4.0。\n"
              "// scripts/derive-shizuoka-road-network-profiles.py で生成する。\n"
              + table("NETWORK_ROAD_SPANS", widths) + "\n" + table("NETWORK_ROAD_CENTERS", centers, False))
    if args.check:
        if OUTPUT.read_text() != source:
            raise ValueError("道路補正の生成結果が一致しません")
    else:
        OUTPUT.write_text(source)


if __name__ == "__main__":
    main()
