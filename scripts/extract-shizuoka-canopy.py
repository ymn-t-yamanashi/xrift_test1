#!/usr/bin/env python3
"""静岡県オルソ画像の緑色の局所極大から沿道の樹冠候補を抽出する。"""
import argparse
import io
import json
import math
from pathlib import Path
import zipfile

import numpy as np
from PIL import Image, ImageFilter
from pyproj import Transformer

from shizuoka_ortho import OrthoSampler, ROOT


def sample_images(cache, route, extent=25):
    # 0.5m間隔の駅程・横断格子を原画像の4点で平均する。
    stations = np.arange(0, math.floor(route[-1, 0] * 2) + 1) * 0.5
    offsets = np.arange(extent * 4) * 0.5 - extent
    transform = Transformer.from_crs(4326, 6676, always_xy=True)
    scale = 111320 * math.cos(math.radians(34.9812895))

    def frame(s):
        x = np.interp(s, route[:, 0], route[:, 1])
        z = np.interp(s, route[:, 0], route[:, 3])
        dx = np.interp(s + 0.5, route[:, 0], route[:, 1]) - np.interp(s - 0.5, route[:, 0], route[:, 1])
        dz = np.interp(s + 0.5, route[:, 0], route[:, 3]) - np.interp(s - 0.5, route[:, 0], route[:, 3])
        length = np.hypot(dx, dz)
        return x, z, -dz / length, dx / length

    coordinates = []
    for ds in (-0.125, 0.125):
        x, z, nx, nz = frame(stations + ds)
        for du in (-0.125, 0.125):
            xx = x[None, :] + (offsets[:, None] + du) * nx[None, :]
            zz = z[None, :] + (offsets[:, None] + du) * nz[None, :]
            coordinates.append(transform.transform(138.4385976 + xx / scale, 34.9812895 - zz / 111320))
    sums = np.zeros((len(offsets), len(stations), 3), dtype=np.uint16)
    counts = np.zeros((4, len(offsets), len(stations)), dtype=bool)
    files = sorted(cache.glob("*.zip"))
    if not files:
        raise SystemExit("取得済みのオルソ画像ZIPがありません")
    for path in files:
        with zipfile.ZipFile(path) as archive:
            a, d, b, e, left, top = map(float, archive.read(
                next(n for n in archive.namelist() if n.endswith(".tfw"))).split())
            if (a, d, b, e) != (0.2, 0, 0, -0.2):
                raise ValueError("画像の座標変換が想定と異なります")
            image = np.asarray(Image.open(io.BytesIO(archive.read(
                next(n for n in archive.namelist() if n.endswith(".tif"))))).convert("RGB"))
            h, w = image.shape[:2]
            for k, (east, north) in enumerate(coordinates):
                col = np.rint((east - left) / a).astype(np.int32)
                row = np.rint((top - north) / -e).astype(np.int32)
                valid = (col >= 0) & (col < w) & (row >= 0) & (row < h) & ~counts[k]
                sums[valid] += image[row[valid], col[valid]]
                counts[k, valid] = True
    rgb = np.zeros_like(sums, dtype=np.uint8)
    complete = counts.all(axis=0)
    rgb[complete] = np.rint(sums[complete] / 4).astype(np.uint8)
    return stations, offsets, rgb, complete


def canopy_mask(rgb, complete):
    r, g, b = rgb.astype(float).transpose(2, 0, 1)
    green = (g > r * 0.94) & (g > b * 1.10) & (g > 35) & (g < 210)
    gray = Image.fromarray(np.clip(0.25 * r + 0.60 * g + 0.15 * b, 0, 255).astype("uint8"))
    small = np.asarray(gray.filter(ImageFilter.GaussianBlur(1.2))).astype(float)
    large = np.asarray(gray.filter(ImageFilter.GaussianBlur(5))).astype(float)
    score = small - large
    green_fraction = np.asarray(Image.fromarray((green * 255).astype("uint8")).filter(
        ImageFilter.GaussianBlur(3))).astype(float) / 255
    maximum = np.asarray(Image.fromarray(np.clip(score + 100, 0, 255).astype("uint8")).filter(
        ImageFilter.MaxFilter(9))).astype(float) - 100
    # 欠損境界で生じる明暗を樹冠と誤認しない。
    safe = np.asarray(Image.fromarray((complete * 255).astype("uint8")).filter(ImageFilter.MinFilter(25))) == 255
    mask = (score >= 5) & (score >= maximum - 0.5) & (green_fraction > 0.78) & safe
    return score, mask


def extract(stations, offsets, rgb, complete, route):
    score, mask = canopy_mask(rgb, complete)
    candidates = []
    for row, col in zip(*np.where(mask)):
        station, offset = float(stations[col]), float(offsets[row])
        if 5.5 <= abs(offset) <= 22:
            candidates.append((station, offset, float(score[row, col])))

    # 折返しで重なる画像範囲も、世界座標で4.8m以上離す。
    def world(s, offset):
        x, z = np.interp(s, route[:, 0], route[:, 1]), np.interp(s, route[:, 0], route[:, 3])
        dx = np.interp(s + 0.5, route[:, 0], route[:, 1]) - np.interp(s - 0.5, route[:, 0], route[:, 1])
        dz = np.interp(s + 0.5, route[:, 0], route[:, 3]) - np.interp(s - 0.5, route[:, 0], route[:, 3])
        length = math.hypot(dx, dz)
        return x - offset * dz / length, z + offset * dx / length

    grid, selected, spacing = {}, [], 4.8
    for s, offset, value in sorted(candidates, key=lambda p: (-p[2], p[0], p[1])):
        x, z = world(s, offset)
        cx, cz = math.floor(x / spacing), math.floor(z / spacing)
        if any(math.hypot(x - a, z - b) < spacing
               for i in range(cx - 1, cx + 2) for j in range(cz - 1, cz + 2)
               for a, b in grid.get((i, j), [])):
            continue
        grid.setdefault((cx, cz), []).append((x, z))
        selected.append((s, offset, round(value, 1)))

    # 全幅の画像が揃う20mごとの区間のみ、従来の配置から切り替える。
    covered = []
    for start in range(0, math.floor(stations[-1]), 20):
        cols = (stations >= start) & (stations < start + 20)
        rows = np.abs(offsets) <= 22
        if not complete[np.ix_(rows, cols)].all():
            continue
        if covered and covered[-1][1] == start:
            covered[-1][1] = start + 20
        else:
            covered.append([start, start + 20])
    selected = [p for p in selected if any(a <= p[0] < b for a, b in covered)]
    return covered, sorted(selected)


def extract_outer(stations, offsets, rgb, complete, route):
    # 片側ごとに画像が揃う20m区間だけを採用する。
    covered = []
    for side in (-1, 1):
        ranges = []
        rows = (offsets * side >= 24) & (offsets * side <= 60)
        for start in range(0, math.floor(stations[-1]), 20):
            cols = (stations >= start) & (stations < start + 20)
            if not complete[np.ix_(rows, cols)].all():
                continue
            if ranges and ranges[-1][1] == start:
                ranges[-1][1] = start + 20
            else:
                ranges.append([start, start + 20])
        covered.append([side, ranges])
    score, mask = canopy_mask(rgb, complete)
    candidates = []
    for row, col in zip(*np.where(mask)):
        s, u = float(stations[col]), float(offsets[row])
        side = -1 if u < 0 else 1
        if 27 <= abs(u) <= 57 and any(a <= s < b for a, b in dict(covered)[side]):
            candidates.append((s, u, float(score[row, col])))

    # 既存の沿道候補との重複も除く。
    import re
    near_source = (ROOT / "nihondaira-world/src/aerialCanopyData.ts").read_text()
    near = [(float(s), float(u)) for s, u in re.findall(
        r"\[([\d.]+),(-?[\d.]+),[\d.]+\]", near_source)]

    def world(s, offset):
        x, z = np.interp(s, route[:, 0], route[:, 1]), np.interp(s, route[:, 0], route[:, 3])
        dx = np.interp(s + 0.5, route[:, 0], route[:, 1]) - np.interp(s - 0.5, route[:, 0], route[:, 1])
        dz = np.interp(s + 0.5, route[:, 0], route[:, 3]) - np.interp(s - 0.5, route[:, 0], route[:, 3])
        length = math.hypot(dx, dz)
        return x - offset * dz / length, z + offset * dx / length

    grid, selected, spacing = {}, [], 4.8
    def insert(x, z):
        key = math.floor(x / spacing), math.floor(z / spacing)
        grid.setdefault(key, []).append((x, z))
    for s, u in near:
        insert(*world(s, u))
    for s, u, value in sorted(candidates, key=lambda p: (-p[2], p[0], p[1])):
        x, z = world(s, u)
        cx, cz = math.floor(x / spacing), math.floor(z / spacing)
        if any(math.hypot(x - a, z - b) < spacing
               for i in range(cx - 1, cx + 2) for j in range(cz - 1, cz + 2)
               for a, b in grid.get((i, j), [])):
            continue
        insert(x, z)
        selected.append((s, u, round(value, 1)))
    return covered, sorted(selected)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True, help="取得済みオルソ画像ZIPのディレクトリ")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true", help="不足する公開索引と画像を取得する")
    parser.add_argument("--outer", action="store_true", help="道路から27〜57mの樹冠候補を抽出する")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    route = np.asarray(ortho.route)
    if args.fetch:
        # 沿道の各図郭を公開索引から取得する。保存済みのZIPを再利用する。
        for station in np.append(np.arange(0, route[-1, 0], 20), route[-1, 0]):
            for offset in ((-60, -40, 0, 40, 60) if args.outer else (-22, -11, 0, 11, 22)):
                try:
                    ortho.sample(float(station), offset)
                except ValueError:
                    continue
    stations, offsets, rgb, complete = sample_images(args.cache, route, 65 if args.outer else 25)
    covered, trees = (extract_outer if args.outer else extract)(stations, offsets, rgb, complete, route)
    if len(trees) < 1000 or not covered:
        raise SystemExit("画像の範囲または樹冠候補が不足しています")
    output = ("// 静岡県 VIRTUAL SHIZUOKA 2021年オルソ画像を加工。CC BY 4.0。\n"
              "// 駅程・横位置は樹冠候補の推定。実測した樹木位置ではない。\n"
              + ("export const OUTER_CANOPY_COVERAGE = " if args.outer else "export const AERIAL_CANOPY_COVERAGE = ")
              + json.dumps(covered, separators=(",", ":")) + " as const\n"
              + ("export const OUTER_CANOPY_CANDIDATES = [\n" if args.outer else "export const AERIAL_CANOPY_CANDIDATES = [\n")
              + "".join(f"  [{s:.1f},{u:.1f},{v:.1f}],\n" for s, u, v in trees)
              + "] as const\n")
    args.output.write_text(output)
    print(f"樹冠候補 {len(trees)}点 / 画像照合範囲 {len(covered)}区間")


if __name__ == "__main__":
    main()
