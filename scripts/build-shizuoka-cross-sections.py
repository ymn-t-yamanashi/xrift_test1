#!/usr/bin/env python3
"""LP横断抽出結果からモデル用相対高と独立照合用断面を生成する。"""
import argparse
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TRAIN = [-40, -28, -18, -12, -8, -6, 6, 8, 12, 18, 28, 40]
CHECK = [-34, -23, -15, -10, -7, 7, 10, 15, 23, 34]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--model-output", type=Path, default=ROOT / "nihondaira-world/src/shizuokaCrossSections.ts")
    parser.add_argument("--check-output", type=Path, default=ROOT / "docs/data/shizuoka-cross-section-check.csv")
    args = parser.parse_args()
    groups = {"train": {}, "check": {}}
    with args.input.open(newline="") as stream:
        for row in csv.DictReader(stream):
            groups[row["kind"]].setdefault(float(row["station_m"]), {})[int(row["offset_m"])] = (
                round(float(row["ground_m"]) * 100) if row["ground_m"] else None)

    def relative(values, offset, anchor):
        a, b = values.get(offset), values.get(anchor)
        return None if a is None or b is None else a - b

    lines = ["// 静岡県 VIRTUAL SHIZUOKA 2021年 LPグリッドを加工。CC BY 4.0。",
             "// 5m間隔。各側の中心線から8m地点を基準とする地表高差（cm）。",
             "export const SHIZUOKA_CROSS_SECTIONS: readonly (readonly (number | null)[])[] = ["]
    train = sorted(groups["train"].items())
    model = []
    for station, values in train:
        if station != len(model) * 5:
            raise ValueError("学習断面の駅程が5m間隔ではありません")
        row = [relative(values, o, -8 if o < 0 else 8) for o in TRAIN if abs(o) != 8 and o != 0]
        model.append(row)
    # 単独の欠損だけを隣接断面から補間する。
    original = [row[:] for row in model]
    for i, row in enumerate(model):
        for col, value in enumerate(row):
            if value is not None:
                continue
            before = next((j for j in range(i - 1, max(-1, i - 3), -1) if original[j][col] is not None), None)
            after = next((j for j in range(i + 1, min(len(model), i + 3)) if original[j][col] is not None), None)
            if before is not None and after is not None and after - before <= 3:
                t = (i - before) / (after - before)
                row[col] = round(original[before][col] * (1 - t) + original[after][col] * t)
    lines.extend("  " + json.dumps(row, separators=(",", ":")) + "," for row in model)
    lines.append("]")
    args.model_output.write_text("\n".join(lines) + "\n")
    with args.check_output.open("w", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["station_m", *CHECK])
        for station, values in sorted(groups["check"].items()):
            writer.writerow([station, *(relative(values, o, -7 if o < 0 else 7) for o in CHECK)])
    print(f"モデル {len(groups['train'])}断面 / 独立照合 {len(groups['check'])}断面")


if __name__ == "__main__":
    main()
