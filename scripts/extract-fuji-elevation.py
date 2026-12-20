#!/usr/bin/env python3
"""富士山周辺の静岡県・山梨県公開標高を格子化する。Pillow が必要。"""
import argparse
from functools import lru_cache
import io
import math
from pathlib import Path
import tempfile
import time
import urllib.error
import urllib.request

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
LAT, LON = 35 + 21 / 60 + 39 / 3600, 138 + 43 / 60 + 39 / 3600
ORIGIN_LAT = 34.9812895
ZOOM, SIZE, MISSING = 12, 512, -32768
SOURCES = ("shizuoka", "yamanashi")


def axis():
    return sorted(set(range(-14000, 14001, 200)) | set(range(-3000, 3001, 100)) | set(range(-1000, 1001, 50)))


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
    parser.add_argument("--fetch", action="store_true", help="不足タイルを取得する")
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "xrift-fuji-elevation")
    parser.add_argument("--output", type=Path, default=ROOT / "nihondaira-world/src/fujiElevationData.ts")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    downloads = 0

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
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "xrift-fuji-research/1.0"}), timeout=40) as response:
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
        lat = LAT - z / 111320
        lon = LON + x / (111320 * math.cos(math.radians(ORIGIN_LAT)))
        px, py = global_pixel(lat, lon)
        ix, iy = math.floor(px), math.floor(py)
        dx, dy = px - ix, py - iy
        for source in SOURCES:
            values = [cell(source, ix, iy), cell(source, ix + 1, iy),
                      cell(source, ix, iy + 1), cell(source, ix + 1, iy + 1)]
            if all(v is not None for v in values):
                a, b, c, d = values
                return round(2 * ((a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy)), source
        return MISSING, None

    coords = axis()
    grid, counts = [], {source: 0 for source in (*SOURCES, None)}
    for z in coords:
        row = []
        for x in coords:
            if math.hypot(x, z) > 14000:
                row.append(MISSING)
                continue
            h, source = sample(x, z)
            counts[source] += 1
            if h != MISSING and not -1000 <= h <= 10000:
                raise ValueError("標高が範囲外です")
            row.append(h)
        grid.append(row)
    # 公開範囲の継ぎ目にある小さな欠損は、周囲600m以内の有効値から補間する。
    original = [row[:] for row in grid]
    filled = 0
    for j, z in enumerate(coords):
        for i, x in enumerate(coords):
            if grid[j][i] != MISSING or math.hypot(x, z) > 13000:
                continue
            weighted = weight_sum = 0
            for v in range(max(0, j - 3), min(len(coords), j + 4)):
                for u in range(max(0, i - 3), min(len(coords), i + 4)):
                    distance = math.hypot(coords[u] - x, coords[v] - z)
                    if 0 < distance <= 600 and original[v][u] != MISSING:
                        weight = 1 / distance ** 2
                        weighted += original[v][u] * weight
                        weight_sum += weight
            if weight_sum:
                grid[j][i] = round(weighted / weight_sum)
                filled += 1
    rows = [", ".join(map(str, row)) for row in grid]
    args.output.write_text(
        "// 静岡県・山梨県公開標高、産総研シームレス標高タイルを加工。出典は docs/fuji-open-elevation.md。\n"
        "// 富士山剣ヶ峯を原点とする東・南方向の距離。標高は0.5m単位、欠損は-32768。\n"
        + "export const FUJI_GRID_AXIS = [" + ", ".join(map(str, coords)) + "] as const\n"
        + "export const FUJI_GRID_HEIGHTS = new Int16Array([\n" + ",\n".join(rows) + "\n])\n",
        encoding="utf-8")
    print(f"{len(coords)}×{len(coords)}格子 / 有効 {counts} / 補間 {filled} / 新規タイル {downloads}")


if __name__ == "__main__":
    main()
