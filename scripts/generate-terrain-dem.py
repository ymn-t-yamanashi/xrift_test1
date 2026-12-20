"""Copernicus GLO-30 から暫定地形格子を再生成する。引数は公開 GeoTIFF のパス。"""
import argparse
import hashlib
import math
import re
from pathlib import Path

import numpy as np
import rasterio

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'nihondaira-world/src/route.ts'
OUTPUT = ROOT / 'nihondaira-world/src/terrainDemData.ts'
ORIGIN_LAT, ORIGIN_LON = 34.9812895, 138.4385976
X_PER_DEGREE = 111320 * math.cos(math.radians(ORIGIN_LAT))
Z_PER_DEGREE = 111320
STEP = 20


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('geotiff', type=Path)
    args = parser.parse_args()
    block = SOURCE.read_text().split('export const ROAD_CENTERLINE_POINTS:')[1].split('] as const')[0]
    rows = re.findall(r'\{ distanceMeters: ([\d.]+), x: ([-\d.]+), y: ([-\d.]+), z: ([-\d.]+) \}', block)
    if len(rows) < 600:
        raise ValueError('道路中心線を読み込めません')
    route = np.array(rows, dtype=float)
    # 道路付近の補正を空間的に滑らかに分布させるため25m間隔に再標本化する。
    stations = np.append(np.arange(0, route[-1, 0], 25), route[-1, 0])
    rx, ry, rz = [np.interp(stations, route[:, 0], route[:, i]) for i in (1, 2, 3)]
    min_x = math.floor((route[:, 1].min() - 160) / STEP) * STEP
    min_z = math.floor((route[:, 3].min() - 160) / STEP) * STEP
    max_x = math.ceil((route[:, 1].max() + 160) / STEP) * STEP
    max_z = math.ceil((route[:, 3].max() + 160) / STEP) * STEP
    gx, gz = np.meshgrid(np.arange(min_x, max_x + STEP, STEP), np.arange(min_z, max_z + STEP, STEP))

    with rasterio.open(args.geotiff) as ds:
        if ds.crs.to_epsg() != 4326:
            raise ValueError('EPSG:4326 の GeoTIFF が必要です')
        raster = ds.read(1).astype(np.float64)
        inverse = ~ds.transform

        def sample(x, z):
            lon = ORIGIN_LON + np.asarray(x) / X_PER_DEGREE
            lat = ORIGIN_LAT - np.asarray(z) / Z_PER_DEGREE
            col, row = inverse * (lon, lat)
            col, row = np.asarray(col) - 0.5, np.asarray(row) - 0.5
            c, r = np.floor(col).astype(int), np.floor(row).astype(int)
            if np.any(c < 0) or np.any(r < 0) or np.any(c + 1 >= raster.shape[1]) or np.any(r + 1 >= raster.shape[0]):
                raise ValueError('標高タイルの範囲外です')
            u, v = col - c, row - r
            result = ((1-u)*(1-v)*raster[r, c] + u*(1-v)*raster[r, c+1]
                      + (1-u)*v*raster[r+1, c] + u*v*raster[r+1, c+1])
            if not np.all(np.isfinite(result)) or np.any(result < -500):
                raise ValueError('無効な標高値があります')
            return result

        datum = float(sample(0, 0))
        raw = sample(gx, gz) - datum
        residual = ry - (sample(rx, rz) - datum)

    # 地表モデルは樹冠を含む。道路の既存縦断との標高差を連続的に補正し、
    # 離れた地形では公開標高に戻す。道路の縦断自体は変更しない。
    correction = np.empty(gx.size)
    flat_x, flat_z = gx.ravel(), gz.ravel()
    for start in range(0, gx.size, 256):
        x = flat_x[start:start+256, None]
        z = flat_z[start:start+256, None]
        distance2 = (x-rx)**2 + (z-rz)**2
        weight = np.exp(-distance2 / (2 * 80**2))
        nearest = np.sqrt(distance2.min(axis=1))
        t = np.clip((nearest - 100) / 200, 0, 1)
        fade = 1 - t*t*(3-2*t)
        correction[start:start+256] = (weight @ residual) / weight.sum(axis=1) * fade

    def encode(values):
        quantized = np.rint(np.asarray(values).ravel() * 10)
        if np.max(np.abs(quantized)) > 32767:
            raise ValueError('格子の値が範囲外です')
        values = quantized.astype(int).tolist()
        return '[\n' + ''.join('  ' + ', '.join(map(str, values[i:i+20])) + ',\n' for i in range(0, len(values), 20)) + ']'

    digest = hashlib.sha256(args.geotiff.read_bytes()).hexdigest()
    OUTPUT.write_text(
        '// Copernicus GLO-30 の再標本化値。生成手順は scripts/generate-terrain-dem.py。\n'
        f'// Source SHA-256: {digest}\n'
        f'export const TERRAIN_DEM_GRID = {{ minX: {min_x}, minZ: {min_z}, step: {STEP}, '
        f'width: {gx.shape[1]}, depth: {gx.shape[0]}, datum: {datum:.6f} }} as const\n'
        '// 各値の単位は0.1m。行は南方向、列は東方向。\n'
        f"export const TERRAIN_DEM_RAW: readonly number[] = {encode(raw)}\n"
        f"export const TERRAIN_DEM_CORRECTION: readonly number[] = {encode(correction)}\n"
    )
    print(f'{OUTPUT}: {gx.shape[1]}×{gx.shape[0]} / 基準 {datum:.2f}m / 道路補正 {residual.min():.1f}〜{residual.max():.1f}m')


if __name__ == '__main__':
    main()
