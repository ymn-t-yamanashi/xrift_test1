#!/usr/bin/env python3
"""道路周囲の静岡県公開標高を2m格子の疎なタイルへ抽出する。Pillow が必要。"""
import argparse
import csv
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
SURVEY = runpy.run_path(str(ROOT / "scripts/survey-shizuoka-elevations.py"))
STEP, CELLS, RADIUS, MISSING = 2, 16, 80, -32768
SIZE = STEP * CELLS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "xrift-shizuoka-elev2")
    parser.add_argument("--samples-output", type=Path, help="格子点から独立した照合点のCSV")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    source = (ROOT / "nihondaira-world/src/route.ts").read_text()
    source = source.split("export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    number = r"(-?[\d.]+)"
    rows = re.findall(rf"distanceMeters: {number}, x: {number}, y: {number}, z: {number}", source)
    route = [(float(x), float(z)) for d, x, _, z in rows if abs(float(d) / 10 - round(float(d) / 10)) < 1e-5]
    if len(route) < 690:
        raise ValueError("道路中心線が不足しています")
    tiles = set()
    for x, z in route:
        for tx in range(math.floor((x - RADIUS) / SIZE), math.floor((x + RADIUS) / SIZE) + 1):
            for tz in range(math.floor((z - RADIUS) / SIZE), math.floor((z + RADIUS) / SIZE) + 1):
                dx = max(tx * SIZE - x, 0, x - (tx + 1) * SIZE)
                dz = max(tz * SIZE - z, 0, z - (tz + 1) * SIZE)
                if math.hypot(dx, dz) <= RADIUS:
                    tiles.add((tx, tz))

    @lru_cache(maxsize=192)
    def image(tx, ty):
        path = args.cache / f"17-{tx}-{ty}.webp"
        if not path.exists():
            url = SURVEY["TILE_URL"].format(z=17, x=tx, y=ty)
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "xrift-route-survey/1.0"}), timeout=40) as response:
                data = response.read()
            if data[12:16] != b"VP8L":
                raise ValueError("可逆 WebP 以外は使用できません")
            path.write_bytes(data)
            time.sleep(0.25)
        with Image.open(io.BytesIO(path.read_bytes())) as source_image:
            if source_image.size != (512, 512):
                raise ValueError("標高タイルの寸法が不正です")
            return source_image.convert("RGBA")

    def pixel(x, y):
        return SURVEY["decode_height"](image(x // 512, y // 512).getpixel((x % 512, y % 512)))

    lat, lon = SURVEY["ORIGIN_LAT"], SURVEY["ORIGIN_LON"]
    scale = 111320 * math.cos(math.radians(lat))

    def sample(x, z):
        px, py = SURVEY["global_pixel"](lat - z / 111320, lon + x / scale)
        ix, iy = math.floor(px), math.floor(py)
        u, v = px - ix, py - iy
        return (pixel(ix, iy) * (1 - u) * (1 - v) + pixel(ix + 1, iy) * u * (1 - v)
                + pixel(ix, iy + 1) * (1 - u) * v + pixel(ix + 1, iy + 1) * u * v)

    output = ["// 静岡県 VIRTUAL SHIZUOKA、産総研シームレス標高タイルを加工。CC BY 4.0。",
              "// 2m格子、0.1m単位。道路周囲のみ。",
              f"export const ROADSIDE_GRID = {{ step: {STEP}, cells: {CELLS} }} as const",
              "export const ROADSIDE_HEIGHT_TILE_INDEX: Readonly<Record<string, number>> = {"]
    missing = 0
    heights = []
    for tile_index, (tx, tz) in enumerate(sorted(tiles)):
        values = []
        for row in range(CELLS):
            for column in range(CELLS):
                try:
                    value = round(sample(tx * SIZE + column * STEP, tz * SIZE + row * STEP) * 10)
                except ValueError:
                    value = MISSING
                    missing += 1
                if not MISSING <= value <= 32767:
                    raise ValueError("標高値が範囲外です")
                values.append(value)
        output.append(f'  "{tx}:{tz}": {tile_index},')
        heights.append("  " + ", ".join(map(str, values)) + ",")
    output.append("}")
    output.append("export const ROADSIDE_HEIGHTS = new Int16Array([")
    output.extend(heights)
    output.append("])")
    args.output.write_text("\n".join(output) + "\n")
    if args.samples_output:
        with args.samples_output.open("w", newline="") as file:
            writer = csv.writer(file, lineterminator="\n")
            writer.writerow(["x", "z", "source_height_m"])
            for i in range(2, len(route) - 2, 3):
                x, z = route[i]
                dx, dz = route[i + 1][0] - route[i - 1][0], route[i + 1][1] - route[i - 1][1]
                length = math.hypot(dx, dz)
                for offset in [-51.3, -30.7, -12.3, 7.3, 19.7, 39.3]:
                    sx, sz = x - dz / length * offset + 0.37, z + dx / length * offset + 0.19
                    writer.writerow([f"{sx:.3f}", f"{sz:.3f}", f"{sample(sx, sz):.3f}"])
    print(f"{len(tiles)}タイル、欠損{missing}点を出力")


if __name__ == "__main__":
    main()
