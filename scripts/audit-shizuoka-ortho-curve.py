"""2021年オルソ画像と山形路面表示の位置を照合する。"""
import argparse
from pathlib import Path
import re
from statistics import mean, median

from shizuoka_ortho import OrthoSampler, ROOT


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", required=True)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    sampler = OrthoSampler(Path(args.cache), args.fetch)
    data = (ROOT / "nihondaira-world/src/aerialCurveMarkingsData.ts").read_text()
    before_red, red = data.split("export const AERIAL_RED_CURVE_MARKINGS =")
    for source, is_red, expected, minimum, middle in [(before_red, False, 38, 20, 28), (red, True, 15, 4, 6)]:
        sections = re.findall(r"side: (-?\d+), direction: (-?\d+), marks: \[(.*?)\] \}", source, re.S)
        scores = []
        for side, direction, marks in sections:
            side, direction = int(side), int(direction)
            for values in re.findall(r"\[(-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\]", marks):
                station, shift, depth, width = map(float, values)
                differences = []
                for i in range(15):
                    t = 0.08 + 0.84 * i / 14
                    s = station + direction * depth * (1 - abs(2 * t - 1))
                    offset = shift + side * (0.12 + t * width)
                    def signal(at):
                        r, g, b = sampler.sample(at, offset)
                        return r - (g + b) / 2 if is_red else min(r, g, b)
                    differences.append(max(-30, min(90, signal(s) - (signal(s - 0.8) + signal(s + 0.8)) / 2)))
                score = mean(differences)
                scores.append(score)
                print(f"{station:.1f}m: 周辺との差 {score:.1f}")
        if len(scores) != expected or min(scores) < minimum or median(scores) < middle:
            raise ValueError("山形表示の件数または画像上の色差が不足しています")
        print(f"計{len(scores)}件、周辺との差の中央値 {median(scores):.1f}")


if __name__ == "__main__":
    main()
