#!/usr/bin/env python3
"""静岡県の公開標高から伊豆半島の遠景格子を作る。Pillow が必要。"""
import argparse
from functools import lru_cache
import io
import json
import math
from pathlib import Path
import tempfile
import time
import urllib.error
import urllib.request

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
LAT, LON = 34.9812895, 138.4385976
LON_METERS = 111320 * math.cos(math.radians(LAT))
STEP, ZOOM, SIZE, MISSING, SEA = 250, 12, 512, -32768, -32767
# 伊豆半島と北側の山地を含め、県の公開範囲内に収める。
MIN_X = math.ceil((138.73 - LON) * LON_METERS / STEP) * STEP
MAX_X = math.floor((139.17 - LON) * LON_METERS / STEP) * STEP
MIN_Z = math.ceil((LAT - 35.24) * 111320 / STEP) * STEP
MAX_Z = math.floor((LAT - 34.58) * 111320 / STEP) * STEP


def global_pixel(lat, lon):
    size = (1 << ZOOM) * SIZE
    return ((lon + 180) / 360 * size,
            (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * size)


def decode(pixel):
    r, g, b, alpha = pixel
    value = (r << 16) | (g << 8) | b
    if alpha != 255 or value == 0x800000:
        return None
    return (value - 0x1000000 if value >= 0x800000 else value) / 100


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", action="store_true", help="不足する公開タイルを取得する")
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "xrift-fuji-elevation")
    parser.add_argument("--output", type=Path, default=ROOT / "nihondaira-world/src/izuElevationData.ts")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    downloads = 0
    source_counts = {}

    @lru_cache(maxsize=96)
    def tile(source, x, y):
        nonlocal downloads
        path = args.cache / f"{source}-{ZOOM}-{x}-{y}.webp"
        absent = path.with_suffix(".missing")
        if absent.exists():
            return None
        if not path.exists():
            if not args.fetch:
                raise FileNotFoundError(f"{path} がありません。取得には --fetch を指定してください")
            url = f"https://gbank.gsj.jp/seamless/elev2/{source}/{ZOOM}/{x}/{y}.webp"
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "xrift-izu-research/1.0"}), timeout=40) as response:
                    data = response.read()
            except urllib.error.HTTPError as error:
                if error.code != 404:
                    raise
                absent.touch()
                return None
            if data[12:16] != b"VP8L":
                raise ValueError("可逆WebP以外は使用できません")
            path.write_bytes(data)
            downloads += 1
            time.sleep(0.2)
        with Image.open(io.BytesIO(path.read_bytes())) as image:
            if image.size != (SIZE, SIZE):
                raise ValueError("タイル寸法が不正です")
            return image.convert("RGBA")

    def cell(source, x, y):
        image = tile(source, x // SIZE, y // SIZE)
        return None if image is None else decode(image.getpixel((x % SIZE, y % SIZE)))

    def sample(x, z):
        lat, lon = LAT - z / 111320, LON + x / LON_METERS
        px, py = global_pixel(lat, lon)
        ix, iy = math.floor(px), math.floor(py)
        dx, dy = px - ix, py - iy
        sources = ["shizuoka"]
        if lat >= 35.1277755 and lon >= 138.9401382:
            sources.append("kanagawa")
        for source in sources:
            values = [cell(source, ix, iy), cell(source, ix + 1, iy),
                      cell(source, ix, iy + 1), cell(source, ix + 1, iy + 1)]
            if all(v is not None for v in values):
                a, b, c, d = values
                source_counts[source] = source_counts.get(source, 0) + 1
                return round(2 * ((a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy))
        return MISSING

    xs, zs = range(MIN_X, MAX_X + 1, STEP), range(MIN_Z, MAX_Z + 1, STEP)
    rows = [[sample(x, z) for x in xs] for z in zs]
    # 芦ノ湖の欠測は海面へ落とさず、国土数値情報の水面高を使う。
    lake = json.loads((ROOT / "docs/data/ashi-lake-boundary.json").read_text())
    polygon = lake["points"]
    min_x, max_x = min(p[0] for p in polygon), max(p[0] for p in polygon)
    min_z, max_z = min(p[1] for p in polygon), max(p[1] for p in polygon)
    def in_lake(x, z):
        if not (min_x <= x <= max_x and min_z <= z <= max_z):
            return False
        inside = False
        for i, (a, b) in enumerate(polygon):
            c, d = polygon[i - 1]
            if (b > z) != (d > z) and x < (c - a) * (z - b) / (d - b) + a:
                inside = not inside
        return inside
    lake_count = 0
    for j, z in enumerate(zs):
        for i, x in enumerate(xs):
            if in_lake(x, z):
                rows[j][i] = round(lake["heightMeters"] * 2)
                lake_count += 1
    # 行政区域の陸域と照合し、海と陸上の欠測を区別する。
    mask = json.loads((ROOT / "docs/data/izu-land-mask.json").read_text())
    width, height = len(xs), len(zs)
    if (mask["minX"], mask["minZ"], mask["step"], mask["width"], mask["height"]) != (MIN_X, MIN_Z, STEP, width, height):
        raise ValueError("陸域格子の寸法が不正です")
    land = [False] * (width * height)
    for j, spans in enumerate(mask["rows"]):
        for left, right in spans:
            land[j * width + left:j * width + right] = [True] * (right - left)
    for j in range(height):
        for i in range(width):
            if rows[j][i] == MISSING and not land[j * width + i]:
                rows[j][i] = SEA
    # 陸上の欠測は1km以内の公開標高から補間する。根拠がなければ欠測のまま残す。
    interpolated = set()
    fill = {}
    for j in range(height):
        for i in range(width):
            if rows[j][i] != MISSING:
                continue
            total = weight = count = 0
            for dj in range(-4, 5):
                for di in range(-4, 5):
                    d2 = di * di + dj * dj
                    if not 0 < d2 <= 16 or not (0 <= i + di < width and 0 <= j + dj < height):
                        continue
                    value = rows[j + dj][i + di]
                    if value in (MISSING, SEA) or not land[(j + dj) * width + i + di]:
                        continue
                    total += value / d2
                    weight += 1 / d2
                    count += 1
            if count >= 3:
                fill[j * width + i] = round(total / weight)
    for index, value in fill.items():
        rows[index // width][index % width] = value
        interpolated.add(index)
    valid = [v for row in rows for v in row if v not in (MISSING, SEA)]
    if not valid or min(valid) < -200 or max(valid) > 4000 or max(valid) < 2600:
        raise ValueError("伊豆の標高範囲が不正です")
    args.output.write_text(
        "// 静岡県・神奈川県の産総研標高タイルと国土数値情報を加工。\n"
        "// ワールド東・南方向の250m格子。標高は0.5m単位、欠損は-32768、海は-32767。\n"
        f"export const IZU_GRID = {{ minX: {MIN_X}, minZ: {MIN_Z}, step: {STEP}, width: {len(xs)}, height: {len(zs)} }} as const\n"
        + "export const IZU_HEIGHTS = new Int16Array([\n"
        + ",\n".join(", ".join(map(str, row)) for row in rows) + "\n])\n"
        + "export const IZU_INTERPOLATED_INDICES = new Uint32Array([" + ",".join(map(str, sorted(interpolated))) + "])\n", encoding="utf-8")
    print(f"伊豆 {len(xs)}×{len(zs)}格子 / 有効 {len(valid)} / 湖面 {lake_count} / 補間 {len(interpolated)} / 標高出典 {source_counts} / 新規タイル {downloads}")


if __name__ == "__main__":
    main()
