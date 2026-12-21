#!/usr/bin/env python3
"""静岡市の眺望地点案と暫定ルートの距離を照合する。"""
import importlib.util
import math
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "road_reference", Path(__file__).with_name("compare-mlit-road.py")
)
reference = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reference)

# 静岡市「地域景観資源（眺望地点）の改定」55〜57ページの記載座標。
VIEWPOINTS = [
    ("日本平公園・茶畑（案）", 34.978537, 138.469615),
    ("日本平公園芝生広場（案）", 34.978083, 138.468361),
    ("日本平さくら通り駐車場北端（案）", 34.978167, 138.469278),
    ("日本平夢テラス3階展望フロア", 34.974750, 138.465917),
    ("日本平夢テラス展望回廊（案）", 34.974167, 138.465361),
    ("吟望台の碑（案）", 34.974028, 138.466111),
]


def main():
    samples = reference.route_samples()
    for name, lat, lon in VIEWPOINTS:
        x = (lon - reference.LON) * reference.SCALE
        z = (reference.LAT - lat) * 111320
        best = (math.inf, 0)
        for a, b in zip(samples, samples[1:]):
            sa, ax, az, *_ = a
            sb, bx, bz, *_ = b
            dx, dz = bx - ax, bz - az
            length_squared = dx * dx + dz * dz
            t = 0 if not length_squared else max(0, min(1, ((x - ax) * dx + (z - az) * dz) / length_squared))
            distance = math.hypot(x - ax - t * dx, z - az - t * dz)
            best = min(best, (distance, sa + t * (sb - sa)))
        print(f"{name}  モデル距離 {best[1]:.0f}m  平面距離 {best[0]:.0f}m")


if __name__ == "__main__":
    main()
