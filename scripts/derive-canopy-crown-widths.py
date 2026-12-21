#!/usr/bin/env python3
"""取得済みの静岡県オルソ画像から樹冠候補の幅を推定する。"""
import argparse
import io
import math
from pathlib import Path
import re
import zipfile

import numpy as np
from PIL import Image, ImageFilter
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "nihondaira-world/src"


def read_candidates(name):
    return [(float(s), float(u)) for s, u, _ in re.findall(
        r"\[([\d.]+),(-?[\d.]+),([\d.]+)\]", (SRC / name).read_text())]


def candidate_coordinates(candidates):
    source = (SRC / "route.ts").read_text().split("export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    route = np.array([tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", source)])
    s, u = np.array(candidates).T
    x = np.interp(s, route[:, 0], route[:, 1])
    z = np.interp(s, route[:, 0], route[:, 3])
    dx = np.interp(s + 0.5, route[:, 0], route[:, 1]) - np.interp(s - 0.5, route[:, 0], route[:, 1])
    dz = np.interp(s + 0.5, route[:, 0], route[:, 3]) - np.interp(s - 0.5, route[:, 0], route[:, 3])
    length = np.hypot(dx, dz)
    x, z = x - u * dz / length, z + u * dx / length
    return Transformer.from_crs(4326, 6676, always_xy=True).transform(
        138.4385976 + x / (111320 * math.cos(math.radians(34.9812895))), 34.9812895 - z / 111320)


def estimate_widths(candidates, cache):
    east, north = candidate_coordinates(candidates)
    # 中心から0.6〜5mを16方向に調べ、緑の明部が連続して弱まる位置を使う。
    radii = np.arange(0.6, 5.01, 0.4)
    angles = np.arange(16) * (2 * np.pi / 16)
    ex = east[:, None, None] + radii[None, :, None] * np.cos(angles)[None, None, :]
    ny = north[:, None, None] + radii[None, :, None] * np.sin(angles)[None, None, :]
    values = np.full(ex.shape, np.nan)
    green = np.full(ex.shape, False)
    for path in sorted(cache.glob("*.zip")):
        with zipfile.ZipFile(path) as archive:
            a, d, b, e, left, top = map(float, archive.read(
                next(n for n in archive.namelist() if n.endswith(".tfw"))).split())
            if (a, d, b, e) != (0.2, 0, 0, -0.2):
                raise ValueError("画像の座標変換が想定と異なります")
            col = np.rint((ex - left) / a).astype(int)
            row = np.rint((ny - top) / e).astype(int)
            # TIFFの寸法を調べ、該当するサンプルがある場合だけ画素を展開する。
            with Image.open(io.BytesIO(archive.read(next(n for n in archive.namelist() if n.endswith(".tif"))))) as image:
                w, h = image.size
                valid = (col >= 0) & (col < w) & (row >= 0) & (row < h) & np.isnan(values)
                if not valid.any():
                    continue
                rgb = np.asarray(image.convert("RGB").filter(ImageFilter.GaussianBlur(1.5)))
                r, g, b = rgb[row[valid], col[valid]].astype(float).T
                values[valid] = 0.25 * r + 0.60 * g + 0.15 * b
                green[valid] = (g > r * 0.94) & (g > b * 1.10) & (g > 35) & (g < 210)
    widths = []
    for v, g in zip(values, green):
        if not np.isfinite(v).all() or g[:2].mean() < 0.75 or g.mean() < 0.55:
            widths.append(0)
            continue
        profile = np.median(v, axis=1)
        center = np.median(profile[:2])
        background = np.median(profile[-3:])
        if center - background < 5:
            widths.append(0)
            continue
        threshold = (center + background) / 2
        crossing = next((i for i in range(2, len(radii) - 1)
                         if profile[i] <= threshold and profile[i + 1] <= threshold), None)
        if crossing is None:
            widths.append(0)
            continue
        # 半値位置を線形補間し、0.1m単位の半径に丸める。0は判定不能。
        prev = max(crossing - 1, 0)
        fraction = np.clip((profile[prev] - threshold) / max(profile[prev] - profile[crossing], 1e-6), 0, 1)
        radius = radii[prev] + fraction * (radii[crossing] - radii[prev])
        widths.append(int(round(radius * 10)) if 1.2 <= radius <= 4.5 else 0)
    return widths


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True, help="取得済みオルソ画像ZIPのディレクトリ")
    parser.add_argument("--output", type=Path, default=SRC / "canopyCrownWidths.ts")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    sections = []
    for name, output in [("aerialCanopyData.ts", "AERIAL_CROWN_RADII_DM"),
                         ("outerCanopyData.ts", "OUTER_CROWN_RADII_DM")]:
        candidates = read_candidates(name)
        widths = estimate_widths(candidates, args.cache)
        if not candidates or not any(widths):
            raise SystemExit("樹冠候補または照合画像が不足しています")
        sections.append("export const " + output + ": readonly number[] = [\n" + "".join(
            "  " + ",".join(map(str, widths[i:i + 32])) + ",\n" for i in range(0, len(widths), 32)) + "]\n")
        print(f"{name}: {len(widths)}候補 / 幅推定{sum(w > 0 for w in widths)}点")
    source = ("// 静岡県 VIRTUAL SHIZUOKA 2021年オルソ画像を加工。CC BY 4.0。\n"
              "// 候補と同じ順序の推定半径（0.1m単位）。0は判定不能。\n" + "".join(sections))
    if args.check:
        if args.output.read_text() != source:
            raise SystemExit("樹冠幅の生成結果が一致しません")
    else:
        args.output.write_text(source)


if __name__ == "__main__":
    main()
