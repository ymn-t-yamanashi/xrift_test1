#!/usr/bin/env python3
"""静岡県のオルソ画像で路面矢羽の候補位置を再照合する。"""
import argparse
import bisect
from functools import lru_cache
import io
import math
from pathlib import Path
import re
import urllib.request
import zipfile

from PIL import Image
import mapbox_vector_tile
from pyproj import Transformer
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[1]
INDEX = "https://gic-shizuoka.s3.ap-northeast-1.amazonaws.com/2025/Vectortile/mw/LP/merge/ortho/15/{x}/{y}.pbf"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true", help="不足する公開データを取得する")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    def cached(name, url):
        path = args.cache / name
        if not path.exists():
            if not args.fetch:
                raise FileNotFoundError(f"{path} がありません。取得には --fetch を指定してください")
            with urllib.request.urlopen(url, timeout=90) as response:
                path.write_bytes(response.read())
        return path

    source = (ROOT / "nihondaira-world/src/route.ts").read_text().split(
        "export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    route = [tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", source)]
    stations = [p[0] for p in route]
    data = (ROOT / "nihondaira-world/src/aerialRoadMarkingsData.ts").read_text()
    marks = []
    for side, direction, entries in re.findall(r"side: (-?\d+), direction: (-?\d+), marks: \[(.*?)\] \}", data, re.S):
        marks.extend((float(s), float(shift), int(side), int(direction))
                     for s, shift in re.findall(r"\[([\d.]+), (-?[\d.]+)\]", entries))
    transform = Transformer.from_crs(4326, 6676, always_xy=True)
    scale = 111320 * math.cos(math.radians(34.9812895))

    def point(s):
        i = min(len(route) - 2, max(0, bisect.bisect_right(stations, s) - 1))
        a, b = route[i], route[i + 1]
        t = (s - a[0]) / (b[0] - a[0])
        return a[1] + (b[1] - a[1]) * t, a[3] + (b[3] - a[3]) * t

    @lru_cache(maxsize=None)
    def index(x, y):
        path = cached(f"index-{x}-{y}.pbf", INDEX.format(x=x, y=y))
        layer = mapbox_vector_tile.decode(path.read_bytes(), default_options={"y_coord_down": True})["Ortho"]
        return [(shape(f["geometry"]), f["properties"]) for f in layer["features"]]

    @lru_cache(maxsize=4)
    def image(mesh, url):
        path = cached(f"{mesh}.zip", url)
        with zipfile.ZipFile(path) as archive:
            a, d, b, e, c, f = map(float, archive.read(next(n for n in archive.namelist() if n.endswith(".tfw"))).split())
            if (a, d, b, e) != (0.2, 0, 0, -0.2):
                raise ValueError("オルソ画像の座標変換が想定と異なります")
            raster = Image.open(io.BytesIO(archive.read(next(n for n in archive.namelist() if n.endswith(".tif")))))
            raster.load()
            return raster, c, f

    def brightness(s, offset):
        x, z = point(s)
        ax, az = point(s - 0.5)
        bx, bz = point(s + 0.5)
        length = math.hypot(bx - ax, bz - az)
        x -= offset * (bz - az) / length
        z += offset * (bx - ax) / length
        lon, lat = 138.4385976 + x / scale, 34.9812895 - z / 111320
        wx = (lon + 180) / 360 * 2**15
        wy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**15
        tx, ty = math.floor(wx), math.floor(wy)
        query = Point((wx - tx) * 4096, (wy - ty) * 4096)
        east, north = transform.transform(lon, lat)
        nearby = sorted(((polygon.distance(query), props) for polygon, props in index(tx, ty)), key=lambda p: p[0])
        for distance, props in nearby:
            if distance > 10:
                break
            raster, left, top = image(props["MESH_NO"], props["URL"])
            col, row = round((east - left) / 0.2), round((top - north) / 0.2)
            if 0 <= col < raster.width and 0 <= row < raster.height:
                return min(raster.getpixel((col, row))[:3])
        raise ValueError(f"画像の範囲外です {s:.2f}m / {offset:.2f}m / {east:.2f}, {north:.2f}")

    scores = []
    for station, shift, side, direction in marks:
        samples = []
        for i in range(11):
            t = 0.14 + 0.072 * i
            s = station + direction * (1 - abs(2 * t - 1)) * 1.15
            offset = shift + side * (0.1 + t * 3.15)
            samples.append(brightness(s, offset) - (brightness(s - 0.6, offset) + brightness(s + 0.6, offset)) / 2)
        scores.append(sum(samples) / len(samples))
    if not scores or min(scores) < 15:
        raise SystemExit("画像との照合差が不足しています。候補位置を再確認してください")
    print(f"矢羽候補 {len(scores)}個 / 局所明度差 最小{min(scores):.1f}・中央値{sorted(scores)[len(scores)//2]:.1f}")


if __name__ == "__main__":
    main()
