#!/usr/bin/env python3
"""県オルソから白い路面文字の明部マスクを生成する。"""
import argparse
from pathlib import Path

from shizuoka_ortho import OrthoSampler, ROOT

OUTPUT = ROOT / "nihondaira-world/src/aerialRoadLetteringData.ts"
START, OFFSET, STEP, WIDTH, HEIGHT = 6081, -2.6, 0.2, 100, 12
SECTIONS = [
    ("AERIAL_LETTERING", START, OFFSET, WIDTH, HEIGHT, False),
    ("AERIAL_LETTERING_2350", 2358, 0.8, 100, 10, False),
    ("AERIAL_ORANGE_MARKING_3520", 3522, -2.8, 30, 9, True),
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    source = ("// 静岡県2021年オルソ画像（CC BY 4.0）の白い路面表示から抽出した明部マスク。\n"
              "// scripts/extract-shizuoka-road-lettering.py で生成。文字の寸法は画像からの概算。\n")
    for name, start, offset, width, height, orange in SECTIONS:
        alpha = bytearray()
        for row in range(height):
            for col in range(width):
                rgb = ortho.sample(start + (col + 0.5) * STEP, offset + (row + 0.5) * STEP)
                # 灰色の舗装を除き、白い塗装候補の明度差を透過率へ変換する。
                signal = (rgb[0] - rgb[2] - 28) / 45 if orange else (min(rgb) - 145) / 35
                alpha.append(max(0, min(255, round(signal * 255))))
        rows = ["    [" + ", ".join(str(v) for v in alpha[r * width:(r + 1) * width]) + "]"
                for r in range(height)]
        tint = "  tint: '#c3975f',\n" if orange else ""
        source += (f"export const {name} = {{ start: {start}, offset: {offset}, step: {STEP}, "
                   f"width: {width}, height: {height},\n" + tint + "  alpha: [\n" + ",\n".join(rows) + "\n  ],\n} as const\n")
    if args.check:
        if OUTPUT.read_text() != source:
            raise ValueError("路面文字マスクの生成結果が一致しません")
    else:
        OUTPUT.write_text(source)


if __name__ == "__main__":
    main()
