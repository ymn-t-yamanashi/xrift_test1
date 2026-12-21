#!/usr/bin/env python3
"""県オルソで白破線の位相と明度差を照合する。"""
import argparse
import json
from pathlib import Path
import statistics
import subprocess
import sys

sys.dont_write_bytecode = True
from shizuoka_ortho import OrthoSampler, ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    for sample_phase in ("0", "0.1"):
        points = json.loads(subprocess.check_output(
            ["node", "scripts/export-white-centerline-points.mjs", sample_phase], cwd=ROOT))
        values = []
        for station, x, z, nx, nz in points:
            def luminance(offset):
                return min(ortho.sample_xy(x + nx * offset, z + nz * offset))
            center = max(luminance(offset) for offset in (-0.2, 0, 0.2))
            values.append((station, center - (luminance(-0.55) + luminance(0.55)) / 2))

        def score(corrected):
            def is_painted(s):
                offset = (2 if s >= 2297 else 3) if corrected else 0
                return (s - 1750 + offset) % 10 < 4
            painted = [v for s, v in values if is_painted(s)]
            gap = [v for s, v in values if not is_painted(s)]
            return statistics.mean(painted) - statistics.mean(gap)

        old, new = score(False), score(True)
        print(f"標本開始 {sample_phase}m / 旧位相 {old:.2f} / 補正位相 {new:.2f}")
        if new - old < 20:
            raise SystemExit("白破線の位相補正による明度差の改善が不足しています")


if __name__ == "__main__":
    main()
