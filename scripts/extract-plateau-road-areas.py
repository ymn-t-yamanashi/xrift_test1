#!/usr/bin/env python3
"""静岡市PLATEAU道路LOD1の水平外形を抽出する。標準ライブラリのみ使用。"""
import argparse
import json
import re
import runpy
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
source = runpy.run_path(str(ROOT / "scripts/extract-plateau-buildings.py"))
LAT, LON, SCALE = source["LAT"], source["LON"], source["SCALE"]
tag, mesh_code = source["tag"], source["mesh_code"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gml-directory", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "nihondaira-world/src/plateauRoadAreaData.ts")
    args = parser.parse_args()
    route_source = (ROOT / "nihondaira-world/src/route.ts").read_text().split(
        "export const ROAD_CENTERLINE_POINTS:")[1].split("] as const")[0]
    route = [(float(x), float(z)) for x, z in re.findall(
        r"distanceMeters: -?[\d.]+, x: (-?[\d.]+), y: -?[\d.]+, z: (-?[\d.]+)", route_source)]
    if len(route) < 2:
        raise ValueError("道路中心線がありません")
    codes = {mesh_code(LAT - (z + dz) / 111320, LON + (x + dx) / SCALE)
             for x, z in route for dx in (-160, 0, 160) for dz in (-160, 0, 160)}
    directory = args.gml_directory or Path(tempfile.gettempdir()) / "xrift-plateau-shizuoka-roads-2023"
    if not args.gml_directory:
        directory.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(source["RemoteZip"](source["URL"])) as archive:
            for entry in archive.infolist():
                if re.fullmatch(r"udx/tran/\d{8}_tran_.*_op\.gml", entry.filename) and entry.filename.split("/")[2][:8] in codes:
                    target = directory / Path(entry.filename).name
                    if not target.exists():
                        target.write_bytes(archive.read(entry))
    files = sorted(p for p in directory.glob("*_tran_*_op.gml") if p.name[:8] in codes)
    if not files:
        raise ValueError("対象CityGMLがありません")
    # 道路区域の外形を切断せず、中心線周辺の図形を選ぶ。
    segments = [(min(a[0], b[0]) - 80, max(a[0], b[0]) + 80,
                 min(a[1], b[1]) - 80, max(a[1], b[1]) + 80) for a, b in zip(route, route[1:])]
    areas = []
    for file in files:
        for _, road in ET.iterparse(file, events=("end",)):
            if tag(road) != "Road":
                continue
            road_id = road.attrib.get("{http://www.opengis.net/gml}id", "")
            surface = next((e for e in road if tag(e) == "lod1MultiSurface"), None)
            if surface is not None:
                for number, polygon in enumerate(e for e in surface.iter() if tag(e) == "Polygon"):
                    rings = []
                    for ring in polygon.iter():
                        if tag(ring) != "posList":
                            continue
                        values = list(map(float, (ring.text or "").split()))
                        if len(values) % 3:
                            raise ValueError("座標の次元が不正です")
                        coords = [[round((values[i + 1] - LON) * SCALE, 2), round((LAT - values[i]) * 111320, 2)]
                                  for i in range(0, len(values), 3)]
                        if len(coords) > 1 and coords[0] == coords[-1]:
                            coords.pop()
                        if len(coords) >= 3:
                            rings.append(coords)
                    if not rings:
                        continue
                    xs, zs = zip(*rings[0])
                    bounds = min(xs), max(xs), min(zs), max(zs)
                    if not any(bounds[0] <= b and bounds[1] >= a and bounds[2] <= d and bounds[3] >= c
                               for a, b, c, d in segments):
                        continue
                    if not road_id:
                        raise ValueError("道路IDがありません")
                    areas.append({"id": f"{road_id}:{number}", "rings": rings})
            road.clear()
    areas.sort(key=lambda area: area["id"])
    if len({a["id"] for a in areas}) != len(areas):
        raise ValueError("道路IDが重複しています")
    content = ("// 静岡市 Project PLATEAU 2023 道路LOD1の水平外形。出典は docs/plateau-road-areas.md。\n"
               "export const PLATEAU_ROAD_AREAS = [\n"
               + "".join("  " + json.dumps(a, ensure_ascii=False, separators=(",", ":")) + ",\n" for a in areas)
               + "] as const\n")
    args.output.write_text(content, encoding="utf-8")
    print(f"道路面 {len(areas)}件 / CityGML {len(files)}件")


if __name__ == "__main__":
    main()
