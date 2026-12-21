#!/usr/bin/env python3
"""県オルソから6080m付近の白い路面文字の明部マスクを生成する。"""
import argparse
from pathlib import Path

from shizuoka_ortho import OrthoSampler, ROOT

OUTPUT = ROOT / "nihondaira-world/src/aerialRoadLetteringData.ts"
START, OFFSET, STEP, WIDTH, HEIGHT = 6081, -2.6, 0.2, 100, 12


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    alpha = bytearray()
    for row in range(HEIGHT):
        for col in range(WIDTH):
            rgb = ortho.sample(START + (col + 0.5) * STEP, OFFSET + (row + 0.5) * STEP)
            # 灰色の舗装を除き、白い塗装候補の明度差を透過率へ変換する。
            alpha.append(max(0, min(255, round((min(rgb) - 145) / 35 * 255))))
    rows = ["    [" + ", ".join(str(v) for v in alpha[r * WIDTH:(r + 1) * WIDTH]) + "]"
            for r in range(HEIGHT)]
    source = ("// 静岡県2021年オルソ画像（CC BY 4.0）の白い路面表示から抽出した明部マスク。\n"
              "// scripts/extract-shizuoka-road-lettering.py で生成。文字の寸法は画像からの概算。\n"
              f"export const AERIAL_LETTERING = {{ start: {START}, offset: {OFFSET}, step: {STEP}, "
              f"width: {WIDTH}, height: {HEIGHT},\n  alpha: [\n" + ",\n".join(rows) + "\n  ],\n} as const\n")
    if args.check:
        if OUTPUT.read_text() != source:
            raise ValueError("路面文字マスクの生成結果が一致しません")
    else:
        OUTPUT.write_text(source)


if __name__ == "__main__":
    main()
