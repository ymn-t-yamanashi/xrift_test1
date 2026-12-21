#!/usr/bin/env python3
"""環境省の現存植生図2024から日本平周辺の植生区画を加工する。"""
import argparse
import json
import math
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERVICE = "https://svr-moej.gisservice.jp/arcgis/rest/services/Hosted/veg2024bk5/FeatureServer/0/query"
PARAMS = dict(f="geojson", where="1=1", geometry="138.436,34.96,138.471,34.984",
              geometryType="esriGeometryEnvelope", inSR=4326, outSR=4326,
              spatialRel="esriSpatialRelIntersects", outFields="fid,凡例コード,凡例名,植生区分,作成年度",
              returnGeometry="true", geometryPrecision=7)
LAT, LON = 34.9812895, 138.4385976
SCALE = 111320 * math.cos(math.radians(LAT))


def kind(name, category):
    if name == "茶畑":
        return "T"
    if name == "竹林":
        return "B"
    if name == "果樹園":
        return "O"
    if name == "低木群落":
        return "S"
    if any(word in name for word in ("マツ", "スギ・ヒノキ", "モミ", "ツガ", "カラマツ")):
        return "C"
    if category in ("ヤブツバキクラス域代償植生", "ヤブツバキクラス域自然植生") and any(
            word in name for word in ("林", "群集", "群落")):
        return "F"
    if "植林" in name:
        return "F"
    if any(word in name for word in ("市街地", "住宅地", "造成地")):
        return "U"
    return "X"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--input", type=Path, help="公式サービスのGeoJSON応答")
    group.add_argument("--download", action="store_true", help="公式サービスから対象範囲を取得")
    args = parser.parse_args()
    if args.input:
        data = json.loads(args.input.read_bytes())
    else:
        with urllib.request.urlopen(SERVICE + "?" + urllib.parse.urlencode(PARAMS), timeout=60) as response:
            data = json.load(response)
    if data.get("exceededTransferLimit") or data.get("properties", {}).get("exceededTransferLimit"):
        raise ValueError("サービスの取得上限を超えています")
    features = []
    legend_names = []
    for feature in sorted(data["features"], key=lambda f: f["properties"]["fid"]):
        p = feature["properties"]
        geometry = feature["geometry"]
        polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
        for polygon in polygons:
            rings = [[[round((lon - LON) * SCALE, 1), round((LAT - lat) * 111320, 1)]
                      for lon, lat, *_ in ring] for ring in polygon]
            outer = rings[0]
            if (max(v[0] for v in outer) < -140 or min(v[0] for v in outer) > 2640
                    or max(v[1] for v in outer) < -220 or min(v[1] for v in outer) > 2060):
                continue
            # 区画の長手方向を辺の長さで重み付けして推定する。
            edges = [(a, b, math.hypot(b[0] - a[0], b[1] - a[1])) for a, b in zip(outer, outer[1:])]
            weight = sum(w for _, _, w in edges)
            if not weight:
                continue
            cx = sum((a[0] + b[0]) / 2 * w for a, b, w in edges) / weight
            cz = sum((a[1] + b[1]) / 2 * w for a, b, w in edges) / weight
            xx = sum(w * ((a[0] + b[0]) / 2 - cx) ** 2 for a, b, w in edges)
            zz = sum(w * ((a[1] + b[1]) / 2 - cz) ** 2 for a, b, w in edges)
            xz = sum(w * ((a[0] + b[0]) / 2 - cx) * ((a[1] + b[1]) / 2 - cz) for a, b, w in edges)
            angle = round(math.atan2(2 * xz, xx - zz) / 2, 5)
            features.append([kind(p["凡例名"], p["植生区分"]), int(p["作成年度"]), angle, rings])
            legend_names.append(p["凡例名"])
    output = ROOT / "nihondaira-world/src/vegetationData.ts"
    output.write_text("// 環境省 生物多様性センター 現存植生図2024 中部ブロックを加工（CC BY 4.0）。\n"
                      "// scripts/extract-vegetation.py で生成。座標はワールドのX・Z、単位m。\n"
                      "export type VegetationKind = 'T' | 'B' | 'O' | 'C' | 'F' | 'U' | 'S' | 'X'\n"
                      "export type VegetationPolygon = readonly [VegetationKind, number, number, readonly (readonly (readonly [number, number])[])[]]\n"
                      "export const VEGETATION_POLYGONS: readonly VegetationPolygon[] = [\n"
                      + "".join("  " + json.dumps(f, ensure_ascii=False, separators=(",", ":")) + ",\n" for f in features)
                      + "]\n"
                      + "// 各区画に対応する原資料の凡例名。\n"
                      + "export const VEGETATION_LEGEND_NAMES: readonly string[] = "
                      + json.dumps(legend_names, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"植生区画 {len(features)}件を出力")


if __name__ == "__main__":
    main()
