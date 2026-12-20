#!/usr/bin/env python3
"""静岡県公開標高タイルから道路周辺の10m地表格子を抽出する。Pillow が必要。"""

import argparse
import io
import math
import re
import runpy
import tempfile
import time
import urllib.request
from functools import lru_cache
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
survey = runpy.run_path(str(ROOT / "scripts/survey-shizuoka-elevations.py"))
STEP = 10
MARGIN = 140
MISSING = -32768


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "xrift-shizuoka-elev2")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    source = (ROOT / "nihondaira-world/src/route.ts").read_text()
    source = source.split("export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    number = r"(-?[\d.]+)"
    rows = [tuple(map(float, row)) for row in re.findall(
        rf"distanceMeters: {number}, x: {number}, y: {number}, z: {number}", source)]
    route = [(x, z) for d, x, _, z in rows if abs(d / 10 - round(d / 10)) < 1e-5]
    route.append((rows[-1][1], rows[-1][3]))
    if len(route) < 690:
        raise ValueError("道路中心線が不足しています")
    min_x = math.floor((min(x for x, _ in route) - MARGIN) / STEP) * STEP
    min_z = math.floor((min(z for _, z in route) - MARGIN) / STEP) * STEP
    max_x = math.ceil((max(x for x, _ in route) + MARGIN) / STEP) * STEP
    max_z = math.ceil((max(z for _, z in route) + MARGIN) / STEP) * STEP
    width, height = (max_x - min_x) // STEP + 1, (max_z - min_z) // STEP + 1

    downloaded = 0

    @lru_cache(maxsize=192)
    def tile(x, y):
        nonlocal downloaded
        path = args.cache / f"17-{x}-{y}.webp"
        if not path.exists():
            request = urllib.request.Request(survey["TILE_URL"].format(z=17, x=x, y=y),
                                             headers={"User-Agent": "xrift-route-survey/1.0"})
            with urllib.request.urlopen(request, timeout=40) as response:
                data = response.read()
            if data[12:16] != b"VP8L":
                raise ValueError("可逆 WebP 以外のタイルは使用できません")
            path.write_bytes(data)
            downloaded += 1
            time.sleep(0.25)
        with Image.open(io.BytesIO(path.read_bytes())) as image:
            if image.size != (512, 512):
                raise ValueError("タイルの寸法が不正です")
            return image.convert("RGBA")

    def cell(x, y):
        return survey["decode_height"](tile(x // 512, y // 512).getpixel((x % 512, y % 512)))

    origin_lat, origin_lon = survey["ORIGIN_LAT"], survey["ORIGIN_LON"]
    lon_scale = 111320 * math.cos(math.radians(origin_lat))

    def sample(x, z):
        px, py = survey["global_pixel"](origin_lat - z / 111320, origin_lon + x / lon_scale)
        ix, iy = math.floor(px), math.floor(py)
        dx, dy = px - ix, py - iy
        return (cell(ix, iy) * (1 - dx) * (1 - dy) + cell(ix + 1, iy) * dx * (1 - dy)
                + cell(ix, iy + 1) * (1 - dx) * dy + cell(ix + 1, iy + 1) * dx * dy)

    values = []
    for zi in range(height):
        for xi in range(width):
            x, z = min_x + xi * STEP, min_z + zi * STEP
            try:
                value = round(sample(x, z) * 10)
            except ValueError:
                value = MISSING
            if not MISSING < value <= 32767:
                raise ValueError("標高値が範囲外です")
            values.append(value)
    rows = [", ".join(map(str, values[i:i + width])) for i in range(0, len(values), width)]
    heights = ",\n".join(rows)
    args.output.write_text(
        "// 静岡県 VIRTUAL SHIZUOKA、産総研シームレス標高タイルを加工。CC BY 4.0。\n"
        "// 10m格子、単位0.1m、欠損値-32768。生成方法と出典は docs/shizuoka-open-elevation.md。\n"
        f"export const SHIZUOKA_TERRAIN_GRID = {{ minX: {min_x}, minZ: {min_z}, step: {STEP}, "
        f"width: {width}, height: {height} }} as const\n"
        f"export const SHIZUOKA_TERRAIN_HEIGHTS = new Int16Array([\n{heights}\n])\n")
    print(f"{width}×{height}格子 / 有効 {sum(v != MISSING for v in values)} / 新規タイル {downloaded}")


if __name__ == "__main__":
    main()
