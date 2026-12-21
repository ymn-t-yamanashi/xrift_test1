#!/usr/bin/env python3
"""県オルソ画像の樹冠候補から相対的な色補正を推定する。"""
import argparse
import colorsys
import io
import math
from pathlib import Path
import re
import runpy
import zipfile

import numpy as np
from PIL import Image
ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "nihondaira-world/src"
helpers = runpy.run_path(str(ROOT / "scripts/derive-canopy-crown-widths.py"))
candidate_coordinates = helpers["candidate_coordinates"]
read_candidates = helpers["read_candidates"]


def sample_colors(candidates, radii, cache):
    east, north = candidate_coordinates(candidates)
    radius = np.clip(np.asarray(radii) * 0.065, 0.45, 1.2)
    angles = np.arange(24) * (2 * np.pi / 24)
    ex = east[:, None] + radius[:, None] * np.cos(angles)[None, :]
    ny = north[:, None] + radius[:, None] * np.sin(angles)[None, :]
    pixels = np.zeros((len(candidates), 24, 3), dtype=np.uint8)
    found = np.zeros((len(candidates), 24), dtype=bool)
    for path in sorted(cache.glob("*.zip")):
        with zipfile.ZipFile(path) as archive:
            a, d, b, e, left, top = map(float, archive.read(
                next(n for n in archive.namelist() if n.endswith(".tfw"))).split())
            if (a, d, b, e) != (0.2, 0, 0, -0.2):
                raise ValueError("画像の座標変換が想定と異なります")
            col = np.rint((ex - left) / a).astype(int)
            row = np.rint((ny - top) / e).astype(int)
            with Image.open(io.BytesIO(archive.read(next(n for n in archive.namelist() if n.endswith(".tif"))))) as image:
                valid = (col >= 0) & (col < image.width) & (row >= 0) & (row < image.height) & ~found
                if not valid.any():
                    continue
                rgb = np.asarray(image.convert("RGB"))
                pixels[valid] = rgb[row[valid], col[valid]]
                found[valid] = True
    return pixels, found


def features(pixels, found):
    result = []
    for colors, available in zip(pixels, found):
        r, g, b = colors.astype(float).T
        green = available & (g > r * 0.94) & (g > b * 1.10) & (g >= 35) & (g <= 210)
        halves = []
        for parity in (0, 1, 2):
            valid = green & (np.arange(24) % 3 == parity)
            if valid.sum() < 5:
                break
            rgb = np.median(colors[valid], axis=0) / 255
            hue = colorsys.rgb_to_hsv(*rgb)[0]
            luminance = float(np.dot(rgb, [0.2126, 0.7152, 0.0722]))
            halves.append((hue, math.log2(luminance)))
        result.append(halves if len(halves) == 3 else None)
    return result


def derive(candidates, radii, cache):
    pixels, found = sample_colors(candidates, radii, cache)
    values = features(pixels, found)
    valid = np.array([v is not None for v in values])
    if not valid.any():
        raise ValueError("樹冠の有効な色候補がありません")
    pairs = np.array([v if v is not None else [(0, 0)] * 3 for v in values])
    # 同じ地域の候補を基準にして、画像全体の明るさの影響を抑える。
    stations = np.array([s for s, _ in candidates])
    offsets = np.array([u for _, u in candidates])
    cells = {}
    for i in np.where(valid)[0]:
        key = (math.floor(stations[i] / 150), math.floor(offsets[i] / 40))
        cells.setdefault(key, []).append(i)
    global_ref = np.median(pairs[valid, :2], axis=(0, 1))
    packed = []
    before = after = 0.0
    checked = 0
    for i, pair in enumerate(pairs):
        if not valid[i]:
            packed.append(0)
            continue
        key = (math.floor(stations[i] / 150), math.floor(offsets[i] / 40))
        neighbors = [j for ds in (-1, 0, 1) for du in (-1, 0, 1)
                     for j in cells.get((key[0] + ds, key[1] + du), []) if j != i]
        local = np.median(pairs[neighbors, :2], axis=(0, 1)) if len(neighbors) >= 12 else global_ref
        ref = (local + global_ref) / 2
        # 方向を3組に分け、補正に使わない画素で色の対応を照合する。
        scale = np.array([0.025, 0.75])
        checked += 1
        hue, light = np.mean(pair[:2], axis=0) - ref
        agreement = max(0, 1 - abs(pair[0, 0] - pair[1, 0]) / 0.025
                        - abs(pair[0, 1] - pair[1, 1]) / 1.5)
        h = int(np.clip(np.rint(hue * 0.30 * agreement / 0.0025), -7, 7))
        l = int(np.clip(np.rint(light * 0.05 * agreement / 0.005), -7, 7))
        predicted = ref + np.array([h * 0.0025 / 0.30, l * 0.005 / 0.05])
        before += float(np.sum(((pair[2] - ref) / scale) ** 2))
        after += float(np.sum(((pair[2] - predicted) / scale) ** 2))
        packed.append((h + 8) * 16 + l + 8 if h or l else 0)
    print(f"有効 {checked}/{len(values)} / 分割画素の正規化誤差 {before / checked:.3f} → {after / checked:.3f}")
    if after >= before:
        raise ValueError("未使用画素との色の対応が改善していません")
    return packed


def read_radii(name):
    source = (SRC / "canopyCrownWidths.ts").read_text().split(f"export const {name}")[1]
    body = re.search(r"= \[([\s\S]*?)\]", source)
    if not body:
        raise ValueError("樹冠半径が見つかりません")
    return [int(v) for v in re.findall(r"\d+", body[1])]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    sections = []
    for name, source, radii in [
        ("AERIAL", "aerialCanopyData.ts", "AERIAL_CROWN_RADII_DM"),
        ("OUTER", "outerCanopyData.ts", "OUTER_CROWN_RADII_DM"),
    ]:
        candidates = read_candidates(source)
        widths = read_radii(radii)
        if len(candidates) != len(widths):
            raise ValueError("候補と半径の数が一致しません")
        values = derive(candidates, widths, args.cache)
        rows = [",".join(map(str, values[i:i + 32])) for i in range(0, len(values), 32)]
        sections.append(f"export const {name}_CANOPY_COLOR: readonly number[] = [\n  " + ",\n  ".join(rows) + ",\n]\n")
    output = "// 静岡県 VIRTUAL SHIZUOKA 2021年オルソ画像を加工。CC BY 4.0。\n" \
        "// 候補順の色補正。0は補正なし。上位4ビットが色相、下位4ビットが明度。\n" + "\n".join(sections)
    path = SRC / "canopyColorData.ts"
    if args.check:
        if path.read_text() != output:
            raise SystemExit("樹冠色の生成結果が一致しません")
    else:
        path.write_text(output)


if __name__ == "__main__":
    main()
