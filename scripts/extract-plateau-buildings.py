#!/usr/bin/env python3
"""静岡市 PLATEAU 2023 の建物を道路周辺に抽出する。標準ライブラリのみ使用。"""
import argparse
import io
import math
import re
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
import zlib
from functools import lru_cache
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
URL = "https://assets.cms.plateau.reearth.io/assets/6e/1b63f3-2c2b-4d3e-9c2b-ff6df591c2e3/22100_shizuoka-shi_city_2023_citygml_3_op.zip"
LAT, LON = 34.9812895, 138.4385976
SCALE = 111320 * math.cos(math.radians(LAT))


class RemoteZip(io.RawIOBase):
    """ZIPの目録と対象ファイルをHTTP Rangeで読み取る。"""
    def __init__(self, url):
        self.url, self.position = url, 0
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as response:
            self.size = int(response.headers["Content-Length"])

    @lru_cache(maxsize=32)
    def block(self, number):
        start = number * 1048576
        end = min(start + 1048575, self.size - 1)
        request = urllib.request.Request(self.url, headers={"Range": f"bytes={start}-{end}"})
        with urllib.request.urlopen(request, timeout=60) as response:
            if response.status != 206:
                raise ValueError("HTTP Rangeに対応していません")
            data = response.read()
        if len(data) != end - start + 1:
            raise ValueError("ZIPの取得サイズが不正です")
        return data

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.position

    def seek(self, offset, whence=0):
        self.position = offset if whence == 0 else self.position + offset if whence == 1 else self.size + offset
        if self.position < 0: raise ValueError("負のZIP位置です")
        return self.position

    def read(self, size=-1):
        remaining = min(self.size - self.position, size if size >= 0 else self.size - self.position)
        result = bytearray()
        while remaining > 0:
            number, offset = divmod(self.position, 1048576)
            data = self.block(number)
            take = min(remaining, len(data) - offset)
            result.extend(data[offset:offset + take])
            self.position += take
            remaining -= take
        return bytes(result)


def mesh_code(lat, lon):
    a, b = int(lat * 1.5), int(lon) - 100
    c, d = int((lat - a / 1.5) * 12), int((lon - int(lon)) * 8)
    e, f = int((lat - a / 1.5 - c / 12) * 120), int((lon - int(lon) - d / 8) * 80)
    return f"{a:02}{b:02}{c}{d}{e}{f}"


def tag(element): return element.tag.split("}")[-1]
def children(element, name): return [child for child in element if tag(child) == name]


def point_segment_distance(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz or 1)))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gml-directory", type=Path, help="取得済みの対象CityGMLディレクトリ")
    parser.add_argument("--output", type=Path, default=ROOT / "nihondaira-world/src/plateauBuildingData.ts")
    args = parser.parse_args()
    source = (ROOT / "nihondaira-world/src/route.ts").read_text().split("export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    route = [(float(x), float(z)) for x, z in re.findall(r"distanceMeters: -?[\d.]+, x: (-?[\d.]+), y: -?[\d.]+, z: (-?[\d.]+)", source)]
    codes = {mesh_code(LAT - (z + dz) / 111320, LON + (x + dx) / SCALE)
             for x, z in route for dx in (-160, 0, 160) for dz in (-160, 0, 160)}
    cache = Path(tempfile.gettempdir()) / "xrift-plateau-shizuoka-2023"
    directory = args.gml_directory or cache
    if not args.gml_directory:
        directory.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(RemoteZip(URL)) as archive:
            for entry in archive.infolist():
                if re.fullmatch(r"udx/bldg/\d{8}_bldg_.*_op\.gml", entry.filename) and entry.filename.split("/")[2][:8] in codes:
                    target = directory / Path(entry.filename).name
                    if not target.exists(): target.write_bytes(archive.read(entry))
    files = sorted(p for p in directory.glob("*_bldg_*_op.gml") if p.name[:8] in codes)
    if not files: raise ValueError("対象CityGMLがありません")
    results = []
    for file in files:
        for _, building in ET.iterparse(file, events=("end",)):
            if tag(building) != "Building": continue
            footprint = children(building, "lod0FootPrint") or children(building, "lod0RoofEdge")
            solid = children(building, "lod1Solid")
            rings = [e for e in footprint[0].iter() if tag(e) == "posList"] if footprint else []
            if len(rings) != 1 or not solid:
                building.clear(); continue
            values = list(map(float, rings[0].text.split()))
            outline = [((values[i + 1] - LON) * SCALE, (LAT - values[i]) * 111320) for i in range(0, len(values) - 2, 3)]
            if len(outline) > 1 and math.dist(outline[0], outline[-1]) < 0.01: outline.pop()
            if len(outline) < 3:
                building.clear(); continue
            area = abs(sum(x * outline[(i + 1) % len(outline)][1] - z * outline[(i + 1) % len(outline)][0]
                           for i, (x, z) in enumerate(outline))) / 2
            if not 20 <= area <= 10000:
                building.clear(); continue
            min_x, max_x = min(p[0] for p in outline), max(p[0] for p in outline)
            min_z, max_z = min(p[1] for p in outline), max(p[1] for p in outline)
            nearby = [(a, b) for a, b in zip(route, route[1:])
                      if max(a[0], b[0]) >= min_x - 110 and min(a[0], b[0]) <= max_x + 110
                      and max(a[1], b[1]) >= min_z - 110 and min(a[1], b[1]) <= max_z + 110]
            # 外形の頂点と中心線の線分の距離で対象範囲を選ぶ。
            if not nearby or min(point_segment_distance(p, a, b) for p in outline for a, b in nearby) > 110:
                building.clear(); continue
            elevations = [float(z) for e in solid[0].iter() if tag(e) == "posList" for z in e.text.split()[2::3]]
            height = max(elevations) - min(elevations) if elevations else 0
            if not 1.5 <= height <= 150:
                building.clear(); continue
            floor = children(building, "storeysAboveGround")
            floors = int(floor[0].text) if floor and (floor[0].text or "").isdigit() else 0
            if not 1 <= floors <= 40: floors = max(1, round(height / 3.15))
            source_id = building.attrib.get("{http://www.opengis.net/gml}id", "")
            if not source_id: raise ValueError("建物IDがありません")
            usages = sorted({e.text.strip() for e in children(building, "usage") if e.text and e.text.strip().isdigit()})
            results.append({"id": 1000000000000 + zlib.crc32(source_id.encode()), "sourceId": source_id,
                            "heightMeters": round(height, 2), "solidBaseElevationMeters": round(min(elevations), 3),
                            "floors": floors, "usages": usages,
                            "outline": [[round(x, 2), round(z, 2)] for x, z in outline]})
            building.clear()
    if len({b["id"] for b in results}) != len(results): raise ValueError("建物IDが重複しています")
    results.sort(key=lambda b: b["sourceId"])
    content = ("// 静岡市 Project PLATEAU 2023 建物LOD1をワールド座標へ加工。出典は docs/plateau-buildings.md。\n"
               "export const PLATEAU_BUILDINGS = [\n"
               + "".join("  " + json.dumps(b, ensure_ascii=False, separators=(",", ":")) + ",\n" for b in results)
               + "] as const\n")
    args.output.write_text(content, encoding="utf-8")
    print(f"PLATEAU建物 {len(results)}件 / CityGML {len(files)}件")


if __name__ == "__main__": main()
