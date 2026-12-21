#!/usr/bin/env python3
"""県の公開LPグリッドで道路沿いの2m格子を更新する。取得済みZIPを使用する。"""
import argparse
import json
import math
from pathlib import Path
import re
import zipfile

import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / "docs/data/shizuoka-canopy-height-sources.json"
GRID = ROOT / "nihondaira-world/src/shizuokaRoadsideGrid.ts"
MISSING = -32768


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--base", type=Path, default=GRID, help="範囲外で使用する既存の2m格子")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--samples-output", type=Path, required=True)
    args = parser.parse_args()
    text = args.base.read_text()
    tiles = {tuple(map(int, k.split(":"))): int(v)
             for k, v in re.findall(r'"(-?\d+:-?\d+)": (\d+),', text)}
    values = np.array(list(map(int, re.findall(r"-?\d+", text.split(
        "export const ROADSIDE_HEIGHTS = new Int16Array([")[1].split("])")[0]))), dtype=np.int64)
    if not tiles or len(values) != len(tiles) * 256:
        raise ValueError("既存格子の寸法が不正です")
    x, z = np.empty(len(values)), np.empty(len(values))
    for (tx, tz), tile in tiles.items():
        i = tile * 256 + np.arange(256)
        x[i], z[i] = (tx * 16 + i % 16) * 2, (tz * 16 + i % 256 // 16) * 2

    # 独立照合点は格子点を避け、駅程全体に分散させる。
    source = (ROOT / "nihondaira-world/src/route.ts").read_text().split(
        "export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    route = np.array([tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", source)])
    rng = np.random.default_rng(185)
    station = np.linspace(0, min(6600, route[-1, 0]), 2002)[1:-1]
    offset = rng.uniform(7, 42, len(station)) * rng.choice([-1, 1], len(station))
    cx = np.interp(station, route[:, 0], route[:, 1])
    cz = np.interp(station, route[:, 0], route[:, 3])
    dx = np.interp(station + .5, route[:, 0], route[:, 1]) - np.interp(station - .5, route[:, 0], route[:, 1])
    dz = np.interp(station + .5, route[:, 0], route[:, 3]) - np.interp(station - .5, route[:, 0], route[:, 3])
    length = np.hypot(dx, dz)
    sx, sz = cx - offset * dz / length, cz + offset * dx / length
    qx, qz = np.concatenate([x, sx]), np.concatenate([z, sz])
    scale = 111320 * math.cos(math.radians(34.9812895))
    transform = Transformer.from_crs(4326, 6676, always_xy=True)
    east, north = transform.transform(138.4385976 + qx / scale, 34.9812895 - qz / 111320)
    east, north = np.asarray(east), np.asarray(north)
    heights = np.full(len(qx), np.nan)
    for entry in json.loads(SOURCES.read_text()):
        path = args.cache / (entry["mesh"] + ".zip")
        with zipfile.ZipFile(path) as archive:
            raw = archive.read(archive.namelist()[0]).replace(b"\r\n", b",").rstrip(b",")
        a = np.fromstring(raw, sep=",").reshape(-1, 5)
        ex, ny = a[:, 1], a[:, 2]
        emin, emax, nmin, nmax = ex.min(), ex.max(), ny.min(), ny.max()
        nx = round((emax - emin) * 2) + 1
        mask = (east >= emin) & (east < emax) & (north > nmin) & (north <= nmax)
        ids = np.where(mask & ~np.isfinite(heights))[0]
        if len(ids):
            gx, gy = (east[ids] - emin) * 2, (nmax - north[ids]) * 2
            ix, iy = np.floor(gx).astype(int), np.floor(gy).astype(int)
            index = iy * nx + ix
            valid = index + nx + 1 < len(a)
            ids, index, gx, gy, ix, iy = (v[valid] for v in (ids, index, gx, gy, ix, iy))
            corners = np.stack([a[index], a[index + 1], a[index + nx], a[index + nx + 1]])
            expected_e = emin + np.stack([ix, ix + 1, ix, ix + 1]) / 2
            expected_n = nmax - np.stack([iy, iy, iy + 1, iy + 1]) / 2
            ok = ((abs(corners[:, :, 1] - expected_e) < .01)
                  & (abs(corners[:, :, 2] - expected_n) < .01)
                  & (corners[:, :, 3] > -9999)).all(axis=0)
            u, v = gx - ix, gy - iy
            h = ((corners[0, :, 3] * (1 - u) + corners[1, :, 3] * u) * (1 - v)
                 + (corners[2, :, 3] * (1 - u) + corners[3, :, 3] * u) * v)
            heights[ids[ok]] = h[ok]
        del a, raw, ex, ny

    known = np.isfinite(heights[:len(values)])
    values[known] = np.rint(heights[:len(values)][known] * 10).astype(int)
    if np.any(values < MISSING) or np.any(values > 32767):
        raise ValueError("標高値が範囲外です")
    lines = ["// 静岡県 VIRTUAL SHIZUOKA のLP格子、産総研シームレス標高を加工。CC BY 4.0。",
             "// 2m格子、0.1m単位。LP欠損・範囲外は既存の標高を使用する。",
             "export const ROADSIDE_GRID = { step: 2, cells: 16 } as const",
             "export const ROADSIDE_HEIGHT_TILE_INDEX: Readonly<Record<string, number>> = {"]
    for (tx, tz), tile in sorted(tiles.items(), key=lambda item: item[1]):
        lines.append(f'  "{tx}:{tz}": {tile},')
    lines.extend(["}", "export const ROADSIDE_HEIGHTS = new Int16Array(["])
    for row in values.reshape(-1, 256):
        lines.append("  " + ", ".join(map(str, row)) + ",")
    lines.append("])")
    args.output.write_text("\n".join(lines) + "\n")
    with args.samples_output.open("w") as stream:
        stream.write("x,z,source_height_m\n")
        for xx, zz, h in zip(sx, sz, heights[len(values):]):
            if np.isfinite(h):
                stream.write(f"{xx:.3f},{zz:.3f},{h:.3f}\n")
    print(f"LP反映 {known.sum()}/{len(values)}点、照合 {np.isfinite(heights[len(values):]).sum()}点")


if __name__ == "__main__":
    main()
