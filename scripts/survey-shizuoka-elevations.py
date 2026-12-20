#!/usr/bin/env python3
"""静岡県の公開標高タイルを暫定道路中心線に沿って抽出する。Pillow が必要。"""

import argparse
import csv
import io
import math
import re
import tempfile
import time
import urllib.request
from functools import lru_cache
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ZOOM = 17
SIZE = 512
ORIGIN_LAT = 34.9812895
ORIGIN_LON = 138.4385976
TILE_URL = "https://gbank.gsj.jp/seamless/elev2/shizuoka/{z}/{x}/{y}.webp"


def decode_height(pixel):
    red, green, blue, alpha = pixel
    value = (red << 16) | (green << 8) | blue
    if alpha != 255 or value == 0x800000:
        raise ValueError("無効な標高セル")
    if value >= 0x800000:
        value -= 0x1000000
    return value / 100


def global_pixel(latitude, longitude):
    width = (1 << ZOOM) * SIZE
    x = (longitude + 180) / 360 * width
    y = (1 - math.asinh(math.tan(math.radians(latitude))) / math.pi) / 2 * width
    return x, y


def route_samples():
    source = (ROOT / "nihondaira-world/src/route.ts").read_text()
    source = source.split("export const ROAD_CENTERLINE_POINTS:", 1)[1].split("] as const", 1)[0]
    number = r"(-?[\d.]+)"
    pattern = rf"distanceMeters: {number}, x: {number}, y: {number}, z: {number}"
    rows = [tuple(map(float, match)) for match in re.findall(pattern, source)]
    if len(rows) < 1000:
        raise ValueError("道路中心線を読み取れません")
    longitude_scale = 111320 * math.cos(math.radians(ORIGIN_LAT))
    for index, (distance, x, _, z) in enumerate(rows):
        if abs(distance / 10 - round(distance / 10)) > 0.00001 and index != len(rows) - 1:
            continue
        yield distance, ORIGIN_LAT - z / 111320, ORIGIN_LON + x / longitude_scale


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="出力する CSV")
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "xrift-shizuoka-elev2")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    downloaded = 0

    @lru_cache(maxsize=32)
    def tile(x, y):
        nonlocal downloaded
        path = args.cache / f"{ZOOM}-{x}-{y}.webp"
        if not path.exists():
            request = urllib.request.Request(
                TILE_URL.format(z=ZOOM, x=x, y=y), headers={"User-Agent": "xrift-route-survey/1.0"}
            )
            with urllib.request.urlopen(request, timeout=40) as response:
                data = response.read()
            if data[12:16] != b"VP8L":
                raise ValueError("可逆 WebP 以外のタイルは標高値に使用できません")
            path.write_bytes(data)
            downloaded += 1
            time.sleep(0.25)
        with Image.open(io.BytesIO(path.read_bytes())) as image:
            if image.size != (SIZE, SIZE):
                raise ValueError("タイルの寸法が不正です")
            return image.convert("RGBA")

    def cell(x, y):
        return decode_height(tile(x // SIZE, y // SIZE).getpixel((x % SIZE, y % SIZE)))

    def sample(latitude, longitude):
        # 産総研の標高タイルはピクセル北西端の値。隣接セルを双線形補間する。
        x, y = global_pixel(latitude, longitude)
        ix, iy = math.floor(x), math.floor(y)
        dx, dy = x - ix, y - iy
        return (
            cell(ix, iy) * (1 - dx) * (1 - dy)
            + cell(ix + 1, iy) * dx * (1 - dy)
            + cell(ix, iy + 1) * (1 - dx) * dy
            + cell(ix + 1, iy + 1) * dx * dy
        )

    rows = [(distance, sample(lat, lon)) for distance, lat, lon in route_samples()]
    with args.output.open("w", newline="") as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(["distance_m", "ground_elevation_m"])
        writer.writerows((f"{distance:.3f}", f"{height:.2f}") for distance, height in rows)
    print(f"{len(rows)}地点 / 標高 {min(h for _, h in rows):.2f}〜{max(h for _, h in rows):.2f}m / 新規タイル {downloaded}枚")


if __name__ == "__main__":
    main()
