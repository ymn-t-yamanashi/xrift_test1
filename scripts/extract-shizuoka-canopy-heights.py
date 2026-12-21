#!/usr/bin/env python3
"""県の点群と地表格子から、画像上の樹冠候補の高さを推定する。"""
import argparse
import json
import math
from pathlib import Path
import re
import struct
import time
import urllib.request
import zipfile
import zlib

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "docs/data/shizuoka-canopy-height-sources.json"
OUTPUT = ROOT / "nihondaira-world/src/shizuokaCanopyHeights.ts"
BLOCKS = 32
POINTS_PER_BLOCK = 12000


def request_range(url, start, end):
    request = urllib.request.Request(url, headers={"Range": f"bytes={start}-{end}"})
    response = urllib.request.urlopen(request, timeout=120)
    if response.status != 206:
        response.close()
        raise ValueError("部分取得に対応していません")
    return response


def read_range(url, start, end):
    with request_range(url, start, end) as response:
        data = response.read()
    if len(data) != end - start + 1:
        raise ValueError("部分取得の長さが一致しません")
    return data


def point_header(header):
    if header[:4] != b"LASF":
        raise ValueError("LASヘッダーがありません")
    start = struct.unpack_from("<I", header, 96)[0]
    fmt, size, count = header[104], struct.unpack_from("<H", header, 105)[0], struct.unpack_from("<I", header, 107)[0]
    scales = struct.unpack_from("<6d", header, 131)
    if fmt not in (0, 1, 2, 3) or size < 20 or count < POINTS_PER_BLOCK or scales != (0.01, 0.01, 0.01, 0, 0, 0):
        raise ValueError(f"未対応のLAS形式 {fmt} / {size} / {count} / {scales}")
    dtype = np.dtype({"names": ["x", "y", "z", "flags", "cls"],
                      "formats": ["<i4", "<i4", "<i4", "u1", "u1"],
                      "offsets": [0, 4, 8, 14, 15], "itemsize": size})
    return start, size, count, dtype


def sample_original(url):
    header = read_range(url, 0, 2047)
    if header[:4] != b"PK\x03\x04":
        raise ValueError("ZIPヘッダーがありません")
    method = struct.unpack_from("<H", header, 8)[0]
    compressed_size = struct.unpack_from("<I", header, 18)[0]
    name, extra = struct.unpack_from("<HH", header, 26)
    zip_start = 30 + name + extra
    if method == 0:
        start, size, count, dtype = point_header(header[zip_start:])
        blocks = []
        for i in range(BLOCKS):
            first = count * i // BLOCKS
            n = min(POINTS_PER_BLOCK, count - first)
            data = read_range(url, zip_start + start + first * size, zip_start + start + (first + n) * size - 1)
            blocks.append(np.frombuffer(data, dtype=dtype).copy())
        return np.concatenate(blocks)
    if method != 8 or not compressed_size:
        raise ValueError("未対応のZIP圧縮形式です")
    # Deflateでは途中から展開できないため、展開しながら同じ点番号の区間を採る。
    decoder = zlib.decompressobj(-15)
    intervals, pieces, position, dtype = None, None, 0, None
    with request_range(url, zip_start, zip_start + compressed_size - 1) as response:
        while chunk := response.read(1024 * 1024):
            data = decoder.decompress(chunk)
            if intervals is None and data:
                start, size, count, dtype = point_header(data)
                intervals = [(start + (count * i // BLOCKS) * size,
                              start + (count * i // BLOCKS + min(POINTS_PER_BLOCK, count - count * i // BLOCKS)) * size)
                             for i in range(BLOCKS)]
                pieces = [bytearray() for _ in intervals]
            if intervals:
                for i, (a, b) in enumerate(intervals):
                    lo, hi = max(a, position), min(b, position + len(data))
                    if lo < hi:
                        pieces[i].extend(data[lo - position:hi - position])
            position += len(data)
    if not decoder.eof or not intervals or any(len(p) != b - a for p, (a, b) in zip(pieces, intervals)):
        raise ValueError("LASの展開または点の抽出が途中で終了しました")
    return np.concatenate([np.frombuffer(p, dtype=dtype) for p in pieces])


def candidates():
    source = (ROOT / "nihondaira-world/src/route.ts").read_text().split(
        "export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    route = np.array([tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", source)])
    groups = []
    for name in ("aerialCanopyData.ts", "outerCanopyData.ts"):
        source = (ROOT / "nihondaira-world/src" / name).read_text().split("CANOPY_CANDIDATES = [")[1].split("] as const")[0]
        groups.append([tuple(map(float, m)) for m in re.findall(r"\[([\d.-]+),\s*([\d.-]+),\s*([\d.-]+)\]", source)])
    rows = np.array(groups[0] + groups[1])
    station, offset = rows[:, 0], rows[:, 1]

    def xy(s):
        return np.interp(s, route[:, 0], route[:, 1]), np.interp(s, route[:, 0], route[:, 3])

    x, z = xy(station)
    ax, az = xy(station - 0.5)
    bx, bz = xy(station + 0.5)
    length = np.hypot(bx - ax, bz - az)
    x -= offset * (bz - az) / length
    z += offset * (bx - ax) / length
    transform = Transformer.from_crs(4326, 6676, always_xy=True)
    east, north = transform.transform(138.4385976 + x / (111320 * math.cos(math.radians(34.9812895))),
                                      34.9812895 - z / 111320)
    return np.column_stack([east, north]), len(groups[0])


def grid_height(path, coords):
    with zipfile.ZipFile(path) as archive:
        raw = archive.read(next(n for n in archive.namelist() if n.lower().endswith(".txt")))
    grid = np.fromstring(raw.replace(b"\r\n", b",").rstrip(b","), sep=",").reshape(-1, 5)
    x, y, z = grid[:, 1], grid[:, 2], grid[:, 3]
    left, bottom = x.min(), y.min()
    ix = np.rint((x - left) * 2).astype(int)
    iy = np.rint((y - bottom) * 2).astype(int)
    raster = np.full((iy.max() + 1, ix.max() + 1), np.nan)
    raster[iy, ix] = z
    u, v = (coords[:, 0] - left) * 2, (coords[:, 1] - bottom) * 2
    valid = (u >= 0) & (v >= 0) & (u < raster.shape[1] - 1) & (v < raster.shape[0] - 1)
    result = np.full(len(coords), np.nan)
    i, j = np.floor(u[valid]).astype(int), np.floor(v[valid]).astype(int)
    a, b = u[valid] - i, v[valid] - j
    result[valid] = ((1 - a) * (1 - b) * raster[j, i] + a * (1 - b) * raster[j, i + 1]
                     + (1 - a) * b * raster[j + 1, i] + a * b * raster[j + 1, i + 1])
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--las-cache", required=True, type=Path)
    parser.add_argument("--grid-cache", required=True, type=Path)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    args.las_cache.mkdir(parents=True, exist_ok=True)
    args.grid_cache.mkdir(parents=True, exist_ok=True)
    coords, split = candidates()
    heights = np.zeros(len(coords), dtype=int)
    confidence = np.zeros(len(coords), dtype=int)
    for source in json.loads(MANIFEST.read_text()):
        mesh = source["mesh"]
        las, grid = args.las_cache / (mesh + ".npy"), args.grid_cache / (mesh + ".zip")
        if args.fetch:
            if not las.exists():
                for attempt in range(4):
                    try:
                        np.save(las, sample_original(source["original"]))
                        break
                    except (OSError, ValueError, zlib.error):
                        if attempt == 3:
                            raise
                        time.sleep(2 ** attempt)
            if not grid.exists():
                with urllib.request.urlopen(source["grid"], timeout=120) as response:
                    grid.write_bytes(response.read())
        points = np.load(las)
        if len(points) != BLOCKS * POINTS_PER_BLOCK:
            raise ValueError(f"{mesh}の点群区間数が一致しません")
        ground_points = points[(points["cls"] & 31) == 2]
        ground_points = ground_points[::max(1, len(ground_points) // 1000)]
        ground_xy = np.column_stack([ground_points["x"], ground_points["y"]]) * 0.01
        heights_at_points = grid_height(grid, np.vstack([coords, ground_xy]))
        ground, check = heights_at_points[:len(coords)], heights_at_points[len(coords):]
        error = np.abs(check - ground_points["z"] * 0.01)
        error = error[np.isfinite(error)]
        if len(error) < 100 or np.median(error) > 0.3 or np.percentile(error, 95) > 1.5:
            raise ValueError(f"{mesh}の地表格子と点群の照合差が大きすぎます")
        xyz = np.column_stack([points["x"], points["y"], points["z"]]) * 0.01
        # この原典の分類6は樹木専用ではなく、建物や架空線も含む地表以外の点。
        above = (points["cls"] & 31) == 6
        non = xyz[above]
        blocks = (np.arange(len(points)) // POINTS_PER_BLOCK)[above]
        tree = cKDTree(non[:, :2])
        for i in np.flatnonzero(np.isfinite(ground)):
            neighbors = tree.query_ball_point(coords[i], 1.6)
            if len(neighbors) < 8:
                continue
            # 別々の点番号区間で十分な点が得られた場合は、樹冠上面の一致も確かめる。
            neighbors = np.array(neighbors)
            first = non[neighbors[blocks[neighbors] % 2 == 0], 2]
            second = non[neighbors[blocks[neighbors] % 2 == 1], 2]
            if min(len(first), len(second)) >= 4 and abs(np.percentile(first, 90) - np.percentile(second, 90)) > 4:
                continue
            height = np.percentile(non[neighbors, 2], 90) - ground[i]
            if 3 <= height <= 28:
                heights[i] = round(height * 10)
                # 架空線のように細長い点分布では、高さの補正を従来の範囲に抑える。
                top = non[neighbors][non[neighbors, 2] >= np.percentile(non[neighbors, 2], 60)]
                if len(top) >= 4:
                    eigen = np.linalg.eigvalsh(np.cov((top[:, :2] - coords[i]).T))
                    ratio = max(0, eigen[0] / eigen[1]) if eigen[1] > 0 else 0
                    spread = math.sqrt(max(0, eigen[0]))
                    spatial = np.clip((ratio - 0.08) / 0.12, 0, 1) * np.clip((spread - 0.20) / 0.15, 0, 1)
                    if min(len(first), len(second)) >= 4:
                        spatial *= np.clip((4 - abs(np.percentile(first, 90) - np.percentile(second, 90))) / 2, 0, 1)
                    else:
                        spatial *= 0.75
                    confidence[i] = round(float(spatial) * 100)
    def array(name, values):
        return f"export const {name}: readonly number[] = [\n" + "".join(
            "  " + ", ".join(map(str, values[i:i + 24])) + ",\n" for i in range(0, len(values), 24)) + "]\n"
    output = ("// 静岡県 VIRTUAL SHIZUOKA 2021年点群・地表格子を加工。CC BY 4.0。\n"
              "// 単位は0.1m。0は候補の高さを推定できなかった箇所。\n"
              + array("AERIAL_CANOPY_HEIGHTS_DM", heights[:split])
              + array("OUTER_CANOPY_HEIGHTS_DM", heights[split:])
              + "// 点群の平面分布に基づく補正係数。0〜100。\n"
              + array("AERIAL_CANOPY_CONFIDENCE_PERCENT", confidence[:split])
              + array("OUTER_CANOPY_CONFIDENCE_PERCENT", confidence[split:]))
    if args.check:
        if OUTPUT.read_text() != output:
            raise ValueError("樹冠高の生成結果が一致しません")
    else:
        OUTPUT.write_text(output)
    print(f"樹冠高 {np.count_nonzero(heights[:split])}/{split}・{np.count_nonzero(heights[split:])}/{len(heights)-split}")


if __name__ == "__main__":
    main()
