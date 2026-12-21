#!/usr/bin/env python3
"""公開地表縦断を平滑化して道路の推定縦断を生成する。標高は路面測量値ではない。"""

import argparse
import bisect
import csv
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "docs/data/shizuoka-ground-profile.csv"
LP_SOURCE = ROOT / "docs/data/shizuoka-render-profile.csv"
PROFILE = ROOT / "nihondaira-world/src/shizuokaRoadProfile.ts"
ROUTE = ROOT / "nihondaira-world/src/route.ts"
# 隧道の地表面は路面と一致しないため、前後の地点を結ぶ。
TUNNEL_BUFFER = (5650, 5780)


def smoothstep(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def fit_profile():
    with LP_SOURCE.open() as f:
        lp = [(float(r["station_m"]), float(r["lp_ground_m"]) if r["lp_ground_m"] else None)
              for r in csv.DictReader(f)]
    if len(lp) < 6900 or any(a[0] >= b[0] for a, b in zip(lp, lp[1:])):
        raise ValueError("LP地表の距離または件数が不正です")
    # 描画中心線の偶数メートルを生成に使用する。欠損は隣接する有効点で補間する。
    valid = [(d, h) for d, h in lp if h is not None and (d % 2 == 0 or d == lp[-1][0])]
    if len(valid) < 3400 or valid[0][0] != 0 or valid[-1][0] != lp[-1][0]:
        raise ValueError("描画中心線のLP地表が不足しています")
    valid_distances = [d for d, _ in valid]
    rows = []
    for d, _ in lp:
        if d % 2 != 0 and d != lp[-1][0]:
            continue
        i = bisect.bisect_left(valid_distances, d)
        if valid_distances[i] == d:
            h = valid[i][1]
        else:
            a, b = valid[i - 1], valid[i]
            if b[0] - a[0] > 30:
                raise ValueError(f"{d}m付近のLP地表の欠損が長すぎます")
            h = a[1] + (b[1] - a[1]) * (d - a[0]) / (b[0] - a[0])
        rows.append((d, h))
    distances = [d for d, _ in rows]
    ground = [h for _, h in rows]
    start, end = distances.index(TUNNEL_BUFFER[0]), distances.index(TUNNEL_BUFFER[1])
    for i in range(start + 1, end):
        t = (distances[i] - distances[start]) / (distances[end] - distances[start])
        ground[i] = ground[start] * (1 - t) + ground[end] * t

    # 山頂入口では短い起伏を残すため平滑化幅を徐々に狭める。
    smoothed = []
    targets = list(range(0, math.ceil(distances[-1]), 5)) + [distances[-1]]
    for distance in targets:
        summit = smoothstep((distance - (distances[-1] - 125)) / 60)
        sigma = 6 * (1 - summit) + 5.8 * summit
        lo, hi = bisect.bisect_left(distances, distance - 3 * sigma), bisect.bisect_right(distances, distance + 3 * sigma)
        weights = [(math.exp(-0.5 * ((d - distance) / sigma) ** 2), h)
                   for d, h in zip(distances[lo:hi], ground[lo:hi])]
        smoothed.append(sum(w * h for w, h in weights) / sum(w for w, _ in weights))
    first_error = ground[0] - smoothed[0]
    last_error = ground[-1] - smoothed[-1]
    for i, d in enumerate(targets):
        smoothed[i] += first_error * (1 - smoothstep(d / 45))
        smoothed[i] += last_error * (1 - smoothstep((distances[-1] - d) / 45))
    # 起終点の高低差は公開LP格子から求め、途中の起伏を保持する。
    profile = [(d, round(h - ground[0], 6)) for d, h in zip(targets, smoothed)]
    return profile, ground[-1] - ground[0]


def slopes(profile):
    spans = [b[0] - a[0] for a, b in zip(profile, profile[1:])]
    grades = [(b[1] - a[1]) / span for a, b, span in zip(profile, profile[1:], spans)]
    result = [grades[0]]
    for i in range(1, len(profile) - 1):
        a, b = grades[i - 1], grades[i]
        if a * b <= 0:
            result.append(0)
        else:
            w1, w2 = 2 * spans[i] + spans[i - 1], spans[i] + 2 * spans[i - 1]
            result.append((w1 + w2) / (w1 / a + w2 / b))
    return result + [grades[-1]]


def interpolate(profile, tangents, distance):
    distance = max(profile[0][0], min(profile[-1][0], distance))
    i = min(len(profile) - 2, bisect.bisect_right([p[0] for p in profile], distance) - 1)
    a, b = profile[i], profile[i + 1]
    span = b[0] - a[0]
    t = (distance - a[0]) / span
    return ((2 * t**3 - 3 * t**2 + 1) * a[1] + (t**3 - 2 * t**2 + t) * span * tangents[i]
            + (-2 * t**3 + 3 * t**2) * b[1] + (t**3 - t**2) * span * tangents[i + 1])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update", action="store_true", help="縦断と道路座標の高さを更新する")
    args = parser.parse_args()
    profile, rise = fit_profile()
    tangents = slopes(profile)
    with SOURCE.open() as f:
        rows = list(csv.DictReader(f))
    origin = float(rows[0]["ground_elevation_m"])
    # 10m格子とLP格子の起終点差を共有標高基準へ合わせる。
    correction = rise - (float(rows[-1]["ground_elevation_m"]) - origin)
    length = profile[-1][0]
    output = ("// 描画中心線で照合した静岡県 VIRTUAL SHIZUOKA のLP地表による推定縦断。CC BY 4.0。\n"
              "// 隧道は補間する。起終点の高低差は公開LP格子に基づく。\n"
              "// scripts/fit-shizuoka-road-profile.py で再生成する。\n"
              "export const SHIZUOKA_ROAD_PROFILE = [\n"
              + "".join(f"  [{d:.3f}, {h:.6f}],\n" for d, h in profile)
              + "] as const\n"
              + f"export const SHIZUOKA_ROAD_ELEVATION_DATUM = {{ originMeters: {origin:.5f}, "
              + f"endCorrectionMeters: {correction:.5f}, lengthMeters: {length:.3f} }} as const\n")
    if args.update:
        PROFILE.write_text(output)
        source = ROUTE.read_text()
        for name in ("ROUTE_POINTS", "ROAD_CENTERLINE_POINTS"):
            begin = source.index(f"export const {name}:")
            end = source.index("] as const", begin)
            part = source[begin:end]
            if name == "ROUTE_POINTS":
                pattern = r"(distanceMeters: ([\d.]+),[^\n]*?\by: )(-?[\d.]+)"
            else:
                pattern = r"(distanceMeters: ([\d.]+), x: -?[\d.]+, y: )(-?[\d.]+)"
            part, count = re.subn(pattern, lambda m: m[1] + f"{interpolate(profile, tangents, float(m[2])):.6f}", part)
            if count < 60:
                raise ValueError(f"{name} の座標が不足しています")
            source = source[:begin] + part + source[end:]
        ROUTE.write_text(source)
    else:
        print(f"{len(profile)}点 / 高低差 {profile[-1][1] - profile[0][1]:.3f}m / "
              f"勾配 {min(tangents) * 100:.2f}〜{max(tangents) * 100:.2f}%")
        if not PROFILE.exists() or PROFILE.read_text() != output:
            raise SystemExit("縦断データが再生成結果と一致しません")


if __name__ == "__main__":
    main()
