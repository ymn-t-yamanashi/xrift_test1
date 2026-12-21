#!/usr/bin/env python3
"""地理座標付きの距離アンカーで平面縮尺をWGS84測地距離と照合する。"""
import math
from pathlib import Path
import re

from pyproj import Geod


def main():
    root = Path(__file__).resolve().parents[1]
    source = (root / "nihondaira-world/src/route.ts").read_text()
    section = source.split("export const ROUTE_POINTS:")[1].split("] as const")[0]
    rows = [tuple(map(float, row)) for row in re.findall(
        r"distanceMeters: ([\d.]+), latitude: ([\d.]+), longitude: ([\d.]+),"
        r" x: (-?[\d.]+), y: (-?[\d.]+), z: (-?[\d.]+)", section)]
    if len(rows) < 2:
        raise SystemExit("距離アンカーを読み取れません")
    geod = Geod(ellps="WGS84")
    plane, geographic, max_relative = 0.0, 0.0, 0.0
    for a, b in zip(rows, rows[1:]):
        chord = math.hypot(b[3] - a[3], b[5] - a[5])
        _, _, surface = geod.inv(a[2], a[1], b[2], b[1])
        if surface <= 0:
            raise SystemExit("地理座標が重複しています")
        plane += chord
        geographic += surface
        max_relative = max(max_relative, abs(chord / surface - 1))
    print(f"{len(rows)}アンカー / 平面弦長合計 {plane:.3f}m / "
          f"WGS84測地線合計 {geographic:.3f}m / 差 {plane - geographic:.3f}m / "
          f"区間最大相対差 {max_relative * 100:.3f}%")
    if max_relative > 0.004:
        raise SystemExit("アンカーの平面縮尺差が0.4%を超えています")


if __name__ == "__main__":
    main()
