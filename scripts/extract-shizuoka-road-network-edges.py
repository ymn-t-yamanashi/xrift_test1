#!/usr/bin/env python3
"""県オルソ画像の外側白線候補を路線全体で照合する。"""
import argparse
import csv
import io
import math
from functools import lru_cache
from pathlib import Path
from statistics import median

from shapely.geometry import Point
from shizuoka_ortho import OrthoSampler

def detect(sampler, station):
    offsets = [i * 0.2 for i in range(-40, 41)]
    values = [[min(sampler.sample(station + d, x)) for x in offsets] for d in [-0.4, 0, 0.4]]
    scores = [median(row[i] - (row[i - 3] + row[i + 3]) / 2 for row in values)
              if 3 <= i < 78 else -100 for i in range(81)]
    peaks = [(offsets[i], scores[i]) for i in range(4, 77)
             if scores[i] >= scores[i - 1] and scores[i] > scores[i + 1] and scores[i] >= 12]
    expected = 6.64 if station >= 5719.113 else 5.64
    pairs = []
    for a, sa in peaks:
        for b, sb in peaks:
            span, center = b - a, (a + b) / 2
            if not (-5.5 <= a <= -1.8 and 1.8 <= b <= 5.5 and 4.7 <= span <= 9
                    and abs(center) <= 1.5 and abs(span - expected) <= 1.8):
                continue
            score = min(sa, sb) + 0.25 * (sa + sb) - 18 * center**2 - 8 * (span - expected)**2
            pairs.append((score, a, b, sa, sb))
    if not pairs:
        raise ValueError(f"{station}mで両側の候補がありません")
    _, a, b, sa, sb = max(pairs)
    return -a, b, min(sa, sb)


class CrossSectionSampler:
    def __init__(self, cache, fetch=False):
        self.source = OrthoSampler(cache, fetch)

    @lru_cache(maxsize=12)
    def row(self, station):
        source = self.source
        x, z = source.point(station)
        ax, az = source.point(station - 0.5)
        bx, bz = source.point(station + 0.5)
        length = math.hypot(bx - ax, bz - az)
        nx, nz = -(bz - az) / length, (bx - ax) / length
        offsets = [i * 0.2 for i in range(-40, 41)]
        lon = [138.4385976 + (x + nx * o) / source.scale for o in offsets]
        lat = [34.9812895 - (z + nz * o) / 111320 for o in offsets]
        east, north = source.transform.transform(lon, lat)
        wx = (lon[40] + 180) / 360 * 2**15
        wy = (1 - math.asinh(math.tan(math.radians(lat[40]))) / math.pi) / 2 * 2**15
        tx, ty = math.floor(wx), math.floor(wy)
        query = Point((wx - tx) * 4096, (wy - ty) * 4096)
        candidates = sorted(((polygon.distance(query), props) for polygon, props in source.index(tx, ty)),
                            key=lambda item: item[0])
        for distance, props in candidates:
            if distance > 10:
                break
            raster, left, top = source.image(props["MESH_NO"], props["URL"])
            pixels = [(round((e - left) / 0.2), round((top - n) / 0.2)) for e, n in zip(east, north)]
            if all(0 <= col < raster.width and 0 <= row < raster.height for col, row in pixels):
                return [raster.getpixel(pixel)[:3] for pixel in pixels]
        # 図郭境界をまたぐ断面は元の取得方法で照合する。
        return [source.sample_xy(x + nx * o, z + nz * o) for o in offsets]

    def sample(self, station, offset):
        i = round(offset * 5) + 40
        if not 0 <= i <= 80:
            raise ValueError("横断位置が範囲外です")
        return self.row(round(station, 3))[i]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--fetch", action="store_true")
    split = parser.add_mutually_exclusive_group()
    split.add_argument("--holdout", action="store_true", help="生成用断面の中間を抽出する")
    split.add_argument("--audit", action="store_true", help="生成用・中間断面とも異なる断面を抽出する")
    parser.add_argument("--check", action="store_true", help="出力先の既存CSVと照合する")
    parser.add_argument("--from-meter", type=int, default=10)
    parser.add_argument("--to-meter", type=int, default=6970)
    args = parser.parse_args()
    sampler = CrossSectionSampler(args.cache, args.fetch)
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["station_m", "negative_m", "positive_m", "score"])
    count = missing = unavailable = 0
    for base in range(args.from_meter, args.to_meter + 1, 5):
        station = base + (1.25 if args.audit else 2.5 if args.holdout else 0)
        if 5660 <= station <= 5770 or station >= 6600:
            continue
        try:
            negative, positive, score = detect(sampler, station)
        except FileNotFoundError:
            missing += 1
            continue
        except ValueError:
            unavailable += 1
            continue
        writer.writerow([f"{station:.1f}", f"{negative:.1f}", f"{positive:.1f}", f"{score:.1f}"])
        count += 1
    if not count:
        raise SystemExit("白線候補を取得できませんでした")
    if args.check:
        if args.output.read_text() != output.getvalue():
            raise ValueError("白線候補の抽出結果が一致しません")
    else:
        args.output.write_text(output.getvalue())
    print(f"白線候補 {count}断面 / キャッシュ不足 {missing} / 候補なし・範囲外 {unavailable}")


if __name__ == "__main__":
    main()
