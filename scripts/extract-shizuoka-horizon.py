#!/usr/bin/env python3
"""静岡県の公開標高から周辺地形を抽出する。Pillow が必要。"""

import argparse
import io
import math
import runpy
import tempfile
import time
import urllib.request
import urllib.error
from functools import lru_cache
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
survey = runpy.run_path(str(ROOT / "scripts/survey-shizuoka-elevations.py"))
MIN_X, MIN_Z, STEP, WIDTH, HEIGHT = -620, -2230, 20, 188, 274
MISSING = -32768


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "xrift-shizuoka-elev2")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    downloaded = 0
    missing = set()

    @lru_cache(maxsize=96)
    def tile(x, y):
        nonlocal downloaded
        if (x, y) in missing:
            return None
        path = args.cache / f"17-{x}-{y}.webp"
        if not path.exists():
            request = urllib.request.Request(
                survey["TILE_URL"].format(z=17, x=x, y=y), headers={"User-Agent": "xrift-route-survey/1.0"}
            )
            try:
                with urllib.request.urlopen(request, timeout=40) as response:
                    data = response.read()
            except urllib.error.HTTPError as error:
                if error.code != 404:
                    raise
                missing.add((x, y))
                return None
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
        image = tile(x // 512, y // 512)
        if image is None:
            raise ValueError("標高タイルがありません")
        return survey["decode_height"](image.getpixel((x % 512, y % 512)))

    lat, lon = survey["ORIGIN_LAT"], survey["ORIGIN_LON"]
    lon_scale = 111320 * math.cos(math.radians(lat))

    def sample(x, z):
        px, py = survey["global_pixel"](lat - z / 111320, lon + x / lon_scale)
        ix, iy = math.floor(px), math.floor(py)
        dx, dy = px - ix, py - iy
        try:
            return round(10 * (cell(ix, iy) * (1 - dx) * (1 - dy) + cell(ix + 1, iy) * dx * (1 - dy)
                               + cell(ix, iy + 1) * (1 - dx) * dy + cell(ix + 1, iy + 1) * dx * dy))
        except ValueError:
            return MISSING

    rows = []
    for row in range(HEIGHT):
        values = [sample(MIN_X + column * STEP, MIN_Z + row * STEP) for column in range(WIDTH)]
        if any(not MISSING <= value <= 32767 for value in values):
            raise ValueError("標高値が範囲外です")
        rows.append(", ".join(map(str, values)))
    args.output.write_text(
        "// 静岡県 VIRTUAL SHIZUOKA、産総研シームレス標高タイルを加工。CC BY 4.0。\n"
        "// 周辺地形20m格子、単位0.1m、欠損値-32768。出典は docs/shizuoka-open-elevation.md。\n"
        f"export const HORIZON_GRID = {{ minX: {MIN_X}, minZ: {MIN_Z}, step: {STEP}, width: {WIDTH}, height: {HEIGHT} }} as const\n"
        "export const HORIZON_HEIGHTS = new Int16Array([\n" + ",\n".join(rows) + "\n])\n"
    )
    print(f"周辺地形 {WIDTH}×{HEIGHT}格子 / 新規タイル {downloaded}")


if __name__ == "__main__":
    main()
