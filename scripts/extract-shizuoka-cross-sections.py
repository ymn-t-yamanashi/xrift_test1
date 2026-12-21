#!/usr/bin/env python3
"""静岡県LPグリッドの道路横断断面を抽出する。取得は --fetch 指定時のみ。"""
import argparse
import csv
import json
import math
from pathlib import Path
import re
import time
import urllib.request
import zipfile

import mapbox_vector_tile
import numpy as np
from pyproj import Transformer
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[1]
INDEX = "https://gic-shizuoka.s3.ap-northeast-1.amazonaws.com/2025/Vectortile/mw/LP/merge/grid/15/{x}/{y}.pbf"
TRAIN_OFFSETS = [-40, -28, -18, -12, -8, -6, 0, 6, 8, 12, 18, 28, 40]
CHECK_OFFSETS = [-34, -23, -15, -10, -7, 7, 10, 15, 23, 34]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)

    def cached(name, url):
        path = args.cache / name
        if not path.exists():
            if not args.fetch:
                raise FileNotFoundError(f"{path} がありません。取得には --fetch を指定してください")
            with urllib.request.urlopen(url, timeout=90) as response:
                path.write_bytes(response.read())
            time.sleep(0.15)
        return path

    source = (ROOT / "nihondaira-world/src/route.ts").read_text()
    source = source.split("export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    route = np.array([tuple(map(float, m)) for m in re.findall(
        r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", source)])
    transform = Transformer.from_crs(4326, 6676, always_xy=True)
    scale = 111320 * math.cos(math.radians(34.9812895))
    indexes, groups, rows = {}, {}, []
    for kind, stations, offsets in [
        ("train", np.arange(0, route[-1, 0] + 1e-8, 5), TRAIN_OFFSETS),
        ("check", np.arange(2.5, route[-1, 0], 5), CHECK_OFFSETS),
    ]:
        for station in stations:
            x, z = np.interp(station, route[:, 0], route[:, 1]), np.interp(station, route[:, 0], route[:, 3])
            dx = np.interp(station + .5, route[:, 0], route[:, 1]) - np.interp(station - .5, route[:, 0], route[:, 1])
            dz = np.interp(station + .5, route[:, 0], route[:, 3]) - np.interp(station - .5, route[:, 0], route[:, 3])
            length = math.hypot(dx, dz)
            for offset in offsets:
                xx, zz = x - offset * dz / length, z + offset * dx / length
                lon, lat = 138.4385976 + xx / scale, 34.9812895 - zz / 111320
                wx = (lon + 180) / 360 * 2**15
                wy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**15
                tx, ty = math.floor(wx), math.floor(wy)
                if (tx, ty) not in indexes:
                    path = cached(f"index-{tx}-{ty}.pbf", INDEX.format(x=tx, y=ty))
                    layer = mapbox_vector_tile.decode(path.read_bytes(), default_options={"y_coord_down": True})["Grid"]
                    indexes[tx, ty] = [(shape(f["geometry"]), f["properties"]) for f in layer["features"]]
                query = Point((wx - tx) * 4096, (wy - ty) * 4096)
                matches = [p for polygon, p in indexes[tx, ty] if polygon.covers(query)]
                row = [kind, float(station), offset, "", "", ""]
                rows.append(row)
                if not matches:
                    continue
                p = matches[0]
                east, north = transform.transform(lon, lat)
                key = (math.floor((east - .25) * 2 + .5), math.floor((north - .25) * 2 + .5))
                groups.setdefault((p["MESH_NO"], p["URL"]), {}).setdefault(key, []).append((row, east, north))

    found = 0
    for (mesh, url), targets in groups.items():
        path = cached(f"{mesh}.zip", url)
        with zipfile.ZipFile(path) as archive, archive.open(archive.namelist()[0]) as stream:
            for line in stream:
                fields = line.split(b",")
                east, north = float(fields[1]), float(fields[2])
                key = (math.floor((east - .25) * 2 + .5), math.floor((north - .25) * 2 + .5))
                for row, e, n in targets.get(key, []):
                    distance = math.hypot(east - e, north - n)
                    if distance <= .36 and (not row[5] or distance < float(row[5])):
                        row[3:6] = [mesh, f"{float(fields[3]):.2f}", f"{distance:.3f}"]
                        found += 1
    with args.output.open("w", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["kind", "station_m", "offset_m", "mesh", "ground_m", "grid_offset_m"])
        writer.writerows(rows)
    print(f"{len(rows)}点 / {found}点照合 / {len(groups)}図郭")


if __name__ == "__main__":
    main()
