#!/usr/bin/env python3
"""4.4km付近の橙色表示候補とモデル上の数字の範囲を照合する。"""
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
    selected = [tuple(map(float, m)) for m in marks if 4390 <= float(m[0]) <= 4420]
    if len(selected) != 1:
        raise SystemExit("4.4km付近の数字が一つに定まりません")
    station, side, offset, width, length = selected[0]
    candidates = []
    for i in range(31):
        for j in range(10):
            s, lateral = 4405 + i * 0.2, -2.1 + j * 0.2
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
