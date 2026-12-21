#!/usr/bin/env python3
"""県オルソの橙色表示候補とモデル上の数字の範囲を照合する。"""
import argparse
from pathlib import Path
import re

from shizuoka_ortho import OrthoSampler, ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    source = (ROOT / "nihondaira-world/src/roadFixtures.ts").read_text()
    section = source.split("export const OBSERVED_PAVEMENT_NUMBER_MARKINGS")[1].split("] as const")[0]
    marks = re.findall(
        r"distanceMeters: ([\d.]+),\s+side: (-?\d+),\s+lateralOffsetMeters: ([\d.]+),"
        r"\s+widthMeters: ([\d.]+),\s+lengthMeters: ([\d.]+)", section)
    for lower, upper, start, rows, lateral_start, columns in [
        (4390, 4420, 4405, 31, -2.1, 10),
        (6300, 6350, 6330, 55, -5, 30),
    ]:
        selected = [tuple(map(float, m)) for m in marks if lower <= float(m[0]) <= upper]
        if len(selected) != 1:
            raise SystemExit(f"{lower}m付近の数字が一つに定まりません")
        station, side, offset, width, length = selected[0]
        candidates = []
        for i in range(rows):
            for j in range(columns):
                s, lateral = start + i * 0.2, lateral_start + j * 0.2
                if abs(lateral) < 0.5:
                    continue
                r, g, b = ortho.sample(s, lateral)
                if r > g + 13 and g > b + 10 and r > 95:
                    candidates.append((s, lateral))
        if not candidates:
            raise SystemExit("橙色表示候補がありません")
        inside = sum(abs(s - station) <= length / 2 + 1e-6
                     and abs(lateral - side * offset) <= width / 2 + 1e-6
                     for s, lateral in candidates)
        print(f"橙色候補 {len(candidates)}点 / 駅程 {min(s for s, _ in candidates):.1f}〜"
              f"{max(s for s, _ in candidates):.1f}m / 横位置 "
              f"{min(o for _, o in candidates):.1f}〜{max(o for _, o in candidates):.1f}m")
        print(f"モデルの数字範囲内 {inside}/{len(candidates)}点")
        if inside / len(candidates) < 0.9:
            raise SystemExit("橙色候補と数字の範囲が十分に重なりません")


if __name__ == "__main__":
    main()
