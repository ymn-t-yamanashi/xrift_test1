#!/usr/bin/env python3
"""静岡県道路台帳のGIS外形と現行ルートの範囲を照合する。"""
import argparse
import io
import math
import re
import zipfile
from pathlib import Path

import shapefile
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--centerlines", type=Path, required=True)
    parser.add_argument("--signs", type=Path, required=True)
    args = parser.parse_args()
    source = (ROOT / "nihondaira-world/src/route.ts").read_text().split(
        "export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    number = r"(-?[\d.]+)"
    rows = re.findall(rf"distanceMeters: {number}, x: {number}, y: {number}, z: {number}", source)
    lat, lon = 34.9812895, 138.4385976
    scale = 111320 * math.cos(math.radians(lat))
    project = Transformer.from_crs(4326, 6676, always_xy=True)
    points = [project.transform(lon + float(x) / scale, lat - float(z) / 111320)
              for distance, x, _, z in rows if float(distance) >= 2283.018]
    if not points:
        raise ValueError("道路中心線がありません")
    margin = 1000
    min_x, max_x = min(p[0] for p in points) - margin, max(p[0] for p in points) + margin
    min_y, max_y = min(p[1] for p in points) - margin, max(p[1] for p in points) + margin
    for path, entry in [(args.centerlines, "dourochushinsen/3次元道路中心線.shp"),
                        (args.signs, "dourohyoshiki/標識3Dデータ.shp")]:
        with zipfile.ZipFile(path, metadata_encoding="cp932") as archive:
            prj = archive.read(entry[:-4] + ".prj").decode("utf-8")
            from pyproj import CRS
            if CRS.from_wkt(prj).to_epsg() != 6676:
                raise ValueError("座標参照系が想定と異なります")
            reader = shapefile.Reader(shp=io.BytesIO(archive.read(entry)),
                                      shx=io.BytesIO(archive.read(entry[:-4] + ".shx")))
            count = 0
            for shape in reader.iterShapes():
                if not shape.points:
                    continue
                left, bottom, right, top = (shape.bbox if hasattr(shape, "bbox")
                                            else (*shape.points[0], *shape.points[0]))
                if right >= min_x and left <= max_x and top >= min_y and bottom <= max_y:
                    count += 1
            print(f"{entry}: 全{len(reader)}件、ルート外接矩形＋1kmとの重なり{count}件")


if __name__ == "__main__":
    main()
