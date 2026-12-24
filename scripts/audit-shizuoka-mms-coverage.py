#!/usr/bin/env python3
"""暫定中心線周辺の静岡県公開MMSタイル一覧を照合する。LASは取得しない。"""
import argparse
import bisect
import json
import math
from pathlib import Path
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
BUCKET_URL = "https://virtual-shizuoka.s3.ap-northeast-1.amazonaws.com/"
S3_NS = {"s": "http://s3.amazonaws.com/doc/2006-03-01/"}
ROUTE_ORIGIN_LAT = 34.9812895
ROUTE_ORIGIN_LON = 138.4385976
CORRIDOR_RADIUS_M = 20
CORRIDOR_STEP_M = 5


def list_objects(prefix="", delimiter=None):
    objects = []
    common_prefixes = []
    token = None
    while True:
        params = {"list-type": "2", "prefix": prefix, "max-keys": "1000"}
        if delimiter:
            params["delimiter"] = delimiter
        if token:
            params["continuation-token"] = token
        url = BUCKET_URL + "?" + urllib.parse.urlencode(params)
        with urllib.request.urlopen(url, timeout=30) as response:
            root = ET.fromstring(response.read())
        objects.extend(
            (item.findtext("s:Key", namespaces=S3_NS), int(item.findtext("s:Size", namespaces=S3_NS)))
            for item in root.findall("s:Contents", S3_NS)
        )
        common_prefixes.extend(
            item.findtext("s:Prefix", namespaces=S3_NS)
            for item in root.findall("s:CommonPrefixes", S3_NS)
        )
        if root.findtext("s:IsTruncated", namespaces=S3_NS) != "true":
            return objects, common_prefixes
        token = root.findtext("s:NextContinuationToken", namespaces=S3_NS)
        if not token:
            raise ValueError("S3応答に次ページのトークンがありません")


def route_vertices():
    source = (ROOT / "nihondaira-world/src/route.ts").read_text(encoding="utf-8")
    section = source.split("export const ROAD_CENTERLINE_POINTS:", 1)[1].split("] as const", 1)[0]
    vertices = [
        tuple(map(float, match))
        for match in re.findall(
            r"distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+)", section
        )
    ]
    stations = [vertex[0] for vertex in vertices]
    if len(vertices) < 2 or stations != sorted(set(stations)):
        raise ValueError("道路中心線の距離順が不正です")
    return vertices


def tile_code(northing, easting):
    """公共測量標準図式の系VIII・地図情報レベル500コードを返す。"""
    row = math.floor((300000 - northing) / 30000)
    column = math.floor((easting + 160000) / 40000)
    if not (0 <= row < 20 and 0 <= column < 8):
        raise ValueError(f"系VIIIの範囲外です: {northing:.2f}, {easting:.2f}")

    north_edge = 300000 - row * 30000
    west_edge = -160000 + column * 40000
    row_5000 = math.floor((north_edge - northing) / 3000)
    column_5000 = math.floor((easting - west_edge) / 4000)
    north_edge_5000 = north_edge - row_5000 * 3000
    west_edge_5000 = west_edge + column_5000 * 4000
    row_500 = math.floor((north_edge_5000 - northing) / 300)
    column_500 = math.floor((easting - west_edge_5000) / 400)
    return f"08{chr(65 + row)}{chr(65 + column)}{row_5000}{column_5000}{row_500}{column_500}"


def route_tiles(vertices, transformer):
    stations = [vertex[0] for vertex in vertices]
    end = stations[-1]
    sample_stations = [float(value) for value in range(math.floor(end) + 1)]
    if end - sample_stations[-1] > 1e-6:
        sample_stations.append(end)

    offsets = [
        (dx, dz)
        for dx in range(-CORRIDOR_RADIUS_M, CORRIDOR_RADIUS_M + 1, CORRIDOR_STEP_M)
        for dz in range(-CORRIDOR_RADIUS_M, CORRIDOR_RADIUS_M + 1, CORRIDOR_STEP_M)
        if dx * dx + dz * dz <= CORRIDOR_RADIUS_M * CORRIDOR_RADIUS_M
    ]
    centerline_tiles = set()
    corridor_tiles = set()
    scale = 111320 * math.cos(math.radians(ROUTE_ORIGIN_LAT))
    longitudes, latitudes, center_indices = [], [], []

    for station in sample_stations:
        index = min(len(vertices) - 2, bisect.bisect_right(stations, station) - 1)
        start, finish = vertices[index], vertices[index + 1]
        fraction = (station - start[0]) / (finish[0] - start[0])
        x = start[1] + (finish[1] - start[1]) * fraction
        z = start[3] + (finish[3] - start[3]) * fraction
        for dx, dz in offsets:
            lon = ROUTE_ORIGIN_LON + (x + dx) / scale
            lat = ROUTE_ORIGIN_LAT - (z + dz) / 111320
            longitudes.append(lon)
            latitudes.append(lat)
            center_indices.append(dx == 0 and dz == 0)

    eastings, northings = transformer.transform(longitudes, latitudes)
    for east, north, is_center in zip(eastings, northings, center_indices):
        code = tile_code(north, east)
        corridor_tiles.add(code)
        if is_center:
            centerline_tiles.add(code)
    return centerline_tiles, corridor_tiles


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", action="store_true", help="公開S3の小さなオブジェクト一覧を照合する")
    args = parser.parse_args()
    if not args.fetch:
        parser.error("公開S3の索引を照合する場合は --fetch を指定してください。LASファイルは取得しません")

    transformer = Transformer.from_crs(4326, 6676, always_xy=True)
    centerline_tiles, corridor_tiles = route_tiles(route_vertices(), transformer)
    _root_objects, prefixes = list_objects(delimiter="/")
    years = sorted(prefix[:-1] for prefix in prefixes if re.fullmatch(r"\d{4}/", prefix))

    yearly_results = []
    base_prefixes = sorted({f"{code[:2]}/{code[2:4]}/" for code in corridor_tiles})
    for year in years:
        objects = []
        for base_prefix in base_prefixes:
            listed, _ = list_objects(f"{year}/MMS/Ground/{base_prefix}")
            objects.extend(listed)
        available_codes = {Path(key).stem.upper() for key, _size in objects}
        yearly_results.append(
            {
                "year": year,
                "listed_objects_in_route_sheets": len(objects),
                "centerline_tile_matches": sorted(centerline_tiles & available_codes),
                "corridor_tile_matches": sorted(corridor_tiles & available_codes),
            }
        )

    print(
        json.dumps(
            {
                "source": "virtual-shizuoka S3 public object listing; LAS/point-cloud files not downloaded",
                "route_samples": "1 m along ROAD_CENTERLINE_POINTS",
                "corridor": f"{CORRIDOR_RADIUS_M} m radial around each sample, {CORRIDOR_STEP_M} m offset grid",
                "centerline_tile_count": len(centerline_tiles),
                "centerline_tiles": sorted(centerline_tiles),
                "corridor_tile_count": len(corridor_tiles),
                "corridor_tiles": sorted(corridor_tiles),
                "survey_years": yearly_results,
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
