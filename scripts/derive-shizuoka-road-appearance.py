#!/usr/bin/env python3
"""公開オルソの明度候補から控えめな路面色補正を生成する。"""
import argparse
import csv
import math
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "docs/data/shizuoka-road-appearance.csv"
OUTPUT = ROOT / "nihondaira-world/src/shizuokaRoadAppearance.ts"


def load_rows():
    with INPUT.open() as stream:
        return [tuple(map(float, row.values())) for row in csv.DictReader(stream)]


def smooth(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def estimate(station, train):
    if station <= 10 or 5650 <= station <= 5780 or station >= 6600:
        return [0, 0]
    values = []
    for side in (1, 2):
        good = [(r[0], r[side], r[side + 2]) for r in train
                if abs(r[0] - station) <= 75 and 50 <= r[side] <= 155 and r[side + 2] <= 20]
        near = [(s, y, spread) for s, y, spread in good if abs(s - station) <= 8]
        if len(good) < 8 or len(near) < 2:
            values.append(0)
            continue
        base = median(y for _, y, _ in good)
        weights = [math.exp(-0.5 * ((s - station) / 4.5)**2) * (1 - spread / 40) for s, _, spread in near]
        level = sum(w * y for w, (_, y, _) in zip(weights, near)) / sum(weights)
        values.append(max(-0.22, min(0.22, (level / base)**2.2 - 1)))
    # 両側に共通する急な暗部は樹影の可能性があるため弱める。
    shadow = 1 - 0.85 * smooth((-max(values) - 0.025) / 0.10)
    edge = min(smooth((station - 10) / 15), smooth(abs(station - 5650) / 15),
               smooth(abs(station - 5780) / 15), smooth((6600 - station) / 15))
    scaled = [max(-0.075, min(0.075, v * 0.45 * shadow * edge)) for v in values]
    # 片側だけに落ちた影が車線境界の強い色差にならないよう制限する。
    common = sum(scaled) / 2
    contrast = max(-0.035, min(0.035, (scaled[0] - scaled[1]) / 2))
    return [round((common + contrast) * 1000), round((common - contrast) * 1000)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    train = [r for r in load_rows() if r[0] % 5 == 0]
    knots = [(s, *estimate(s, train)) for s in range(10, 6601, 5)]
    source = ("// 静岡県 VIRTUAL SHIZUOKA 2021年オルソを加工。CC BY 4.0。\n"
              "// 明度候補に基づく推定値。scripts/derive-shizuoka-road-appearance.py で生成。\n"
              "export const ROAD_APPEARANCE: readonly (readonly [number, number, number])[] = [\n"
              + "".join(f"  [{s}, {left}, {right}],\n" for s, left, right in knots) + "]\n")
    if args.check:
        if OUTPUT.read_text() != source:
            raise ValueError("路面色補正の生成結果が一致しません")
    else:
        OUTPUT.write_text(source)


if __name__ == "__main__":
    main()
