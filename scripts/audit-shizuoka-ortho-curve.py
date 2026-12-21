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
    sections = re.findall(r"side: (-?\d+), direction: (-?\d+), marks: \[(.*?)\] \}", data, re.S)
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
                light = lambda at: min(sampler.sample(at, offset))
                differences.append(max(-30, min(90, light(s) - (light(s - 0.8) + light(s + 0.8)) / 2)))
            score = mean(differences)
            scores.append(score)
            print(f"{station:.1f}m: 周辺との明度差 {score:.1f}")
    if len(scores) != 38:
        raise ValueError("山形表示の件数が一致しません")
    if min(scores) < 20 or median(scores) < 28:
        raise ValueError("山形表示の画像上の明度差が不足しています")
    print(f"計{len(scores)}件、明度差の中央値 {median(scores):.1f}")


if __name__ == "__main__":
    main()
