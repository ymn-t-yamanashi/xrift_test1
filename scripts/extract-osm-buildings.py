#!/usr/bin/env python3
"""OSM XML から道路周辺の建物外形を抽出する。出力データは ODbL 1.0。"""
import argparse
import json
import math
import re
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
URL = 'https://api.openstreetmap.org/api/0.6/map?bbox=138.4369,34.9625,138.4677,34.9836'
LAT, LON = 34.9812895, 138.4385976
SCALE = 111320 * math.cos(math.radians(LAT))


def distance_squared(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz or 1)))
    return (p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dz) ** 2


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', type=Path, help='OSM XML。省略時は対象範囲を取得する')
    parser.add_argument('--output', type=Path, default=ROOT / 'nihondaira-world/src/osmBuildingData.ts')
    args = parser.parse_args()
    if args.input:
        raw = args.input.read_bytes()
    else:
        request = urllib.request.Request(URL, headers={'User-Agent': 'NihondairaWorldResearch/1.0'})
        with urllib.request.urlopen(request, timeout=90) as response:
            raw = response.read()
    root = ET.fromstring(raw)
    nodes = {n.get('id'): ((float(n.get('lon')) - LON) * SCALE, (LAT - float(n.get('lat'))) * 111320)
             for n in root.findall('node')}
    source = (ROOT / 'nihondaira-world/src/route.ts').read_text().split('export const ROAD_CENTERLINE_POINTS:')[1].split('] as const')[0]
    number = r'(-?[\d.]+)'
    route = [(float(x), float(z)) for _, x, _, z in re.findall(
        rf'distanceMeters: {number}, x: {number}, y: {number}, z: {number}', source)]
    buildings = []
    for way in root.findall('way'):
        tags = {t.get('k'): t.get('v') for t in way.findall('tag')}
        kind = tags.get('building')
        if not kind or kind in ('no', 'roof', 'construction') or tags.get('building:part'):
            continue
        refs = [n.get('ref') for n in way.findall('nd')]
        if len(refs) < 4 or refs[0] != refs[-1] or any(ref not in nodes for ref in refs):
            continue
        polygon = [nodes[ref] for ref in refs[:-1]]
        area = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(polygon, polygon[1:] + polygon[:1]))) / 2
        if area < 20 or area > 4000:
            continue
        distance = min(distance_squared(p, a, b) for p in polygon for a, b in zip(route, route[1:])) ** 0.5
        if distance > 110 or distance < 10:
            continue
        # 高さ属性がない建物は描画側で推定する。名称や個人情報は出力しない。
        buildings.append({'id': int(way.get('id')), 'kind': kind,
                          'outline': [[round(x, 2), round(z, 2)] for x, z in polygon]})
    buildings.sort(key=lambda b: b['id'])
    content = ('// OpenStreetMap contributors / ODbL 1.0。建物外形を抽出しワールド座標へ加工。\n'
               '// https://www.openstreetmap.org/copyright\n'
               'export const OSM_BUILDING_FOOTPRINTS = [\n' +
               ''.join('  ' + json.dumps(b, ensure_ascii=False, separators=(',', ':')) + ',\n' for b in buildings) +
               '] as const\n')
    args.output.write_text(content)
    print(f'建物外形 {len(buildings)}件を出力')


if __name__ == '__main__':
    main()
