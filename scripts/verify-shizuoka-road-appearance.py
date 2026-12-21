#!/usr/bin/env python3
"""生成に使わない中間断面で路面明度補正の傾向を検査する。"""
import math
import runpy
from pathlib import Path
from statistics import median

model = runpy.run_path(str(Path(__file__).resolve().with_name("derive-shizuoka-road-appearance.py")))
rows = model["load_rows"]()
train = [r for r in rows if r[0] % 5 == 0]
holdout = [r for r in rows if r[0] % 5 != 0]
knots = {s: model["estimate"](s, train) for s in range(10, 6601, 5)}
for side in (1, 2):
    before = after = 0
    count = 0
    for row in holdout:
        station, level, spread = row[0], row[side], row[side + 2]
        if not (10 < station < 6600 and not 5650 <= station <= 5780 and 50 <= level <= 155 and spread <= 20):
            continue
        neighbors = [r[side] for r in train if abs(r[0] - station) <= 75
                     and 50 <= r[side] <= 155 and r[side + 2] <= 20]
        if len(neighbors) < 8:
            continue
        target = max(-0.22, min(0.22, (level / median(neighbors))**2.2 - 1))
        start = math.floor(station / 5) * 5
        t = model["smooth"]((station - start) / 5)
        correction = (knots[start][side - 1] * (1 - t) + knots[start + 5][side - 1] * t) / 1000
        before += target**2
        after += (target - correction)**2
        count += 1
    assert count >= 500 and after < before * 0.9, (side, count, before, after)
    print(f"側{side}: 中間{count}断面 / 明度指標RMS {math.sqrt(before/count):.4f}→{math.sqrt(after/count):.4f}")
