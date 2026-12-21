#!/usr/bin/env python3
"""県の2021年点群から、照合可能な建物の屋根平面を抽出する。"""
import argparse
import importlib.util
import json
import math
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree
from shapely import contains_xy, multipoints
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "nihondaira-world/src/plateauBuildingData.ts"
OUTPUT = ROOT / "nihondaira-world/src/shizuokaBuildingRoofs.ts"
AUDIT = ROOT / "docs/data/shizuoka-building-roofs.json"
SOURCES = ROOT / "docs/data/shizuoka-canopy-height-sources.json"
LAT, LON = 34.9812895, 138.4385976
SCALE = 111320 * math.cos(math.radians(LAT))


def fit_plane(design, heights):
    weights = np.ones(len(heights))
    for _ in range(12):
        beta = np.linalg.lstsq(design * weights[:, None], heights * weights, rcond=None)[0]
        residual = heights - design @ beta
        weights = 1 / np.sqrt(np.maximum(1, np.abs(residual) / 0.18))
    return beta


def classify(outline, xy, heights, building):
    poly = Polygon(outline)
    if len(xy) < 80 or multipoints(xy).convex_hull.intersection(poly).area < poly.area * 0.65:
        return None
    center = np.array(poly.centroid.coords[0])
    local = xy - center
    cells = np.floor(local / 2).astype(int)
    train = (cells[:, 0] + cells[:, 1]) % 2 == 0
    if min(train.sum(), (~train).sum()) < 25:
        return None
    design = np.column_stack([np.ones(len(local)), local])
    beta = fit_plane(design[train], heights[train])
    flat = float(np.median(heights[train]))
    flat_error = float(np.percentile(np.abs(heights[~train] - flat), 80))
    error = np.abs(heights[~train] - design[~train] @ beta)
    e80, e95 = np.percentile(error, [80, 95])
    if flat_error <= 0.23 and abs(flat) <= 1.5 and np.percentile(np.abs(heights[~train] - flat), 95) <= 1.2:
        beta = np.array([flat, 0, 0])
        e80, e95 = np.percentile(np.abs(heights[~train] - flat), [80, 95])
        kind = "flat"
    else:
        slope = np.linalg.norm(beta[1:])
        if not (0.08 <= slope <= 0.7 and abs(beta[0]) <= 2.5
                and e80 <= 0.4 and e95 <= 1.7 and e80 + 0.15 < flat_error):
            return None
        beta = fit_plane(design, heights)
        kind = "plane"
    if kind == "flat" and (abs(beta[0]) < 0.2 and building["usages"] not in (["411"], ["413"])):
        return None
    corner_offsets = np.column_stack([np.ones(len(outline)), np.array(outline) - center]) @ beta
    if (min(corner_offsets) < -building["heightMeters"] + max(2.4, building["floors"] * 2.1)
            or max(abs(corner_offsets)) > 4.5):
        return None
    roof = {"center": [round(float(v), 4) for v in center],
            "offset": round(float(beta[0]), 4), "slopeX": round(float(beta[1]), 5),
            "slopeZ": round(float(beta[2]), 5)}
    audit = {"kind": kind, "points": len(heights), "error80Meters": round(float(e80), 3),
             "error95Meters": round(float(e95), 3), "flatError80Meters": round(flat_error, 3)}
    return roof, audit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--las-cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    args.las_cache.mkdir(parents=True, exist_ok=True)
    spec = importlib.util.spec_from_file_location("canopy", ROOT / "scripts/extract-shizuoka-canopy-heights.py")
    canopy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(canopy)
    clouds = []
    for source in json.loads(SOURCES.read_text()):
        path = args.las_cache / (source["mesh"] + ".npy")
        if not path.exists() and args.fetch:
            np.save(path, canopy.sample_original(source["original"]))
        data = np.load(path)
        data = data[(data["cls"] & 31) == 6]
        clouds.append(np.column_stack([data["x"], data["y"], data["z"]]) * 0.01)
    xyz = np.concatenate(clouds)
    tree = cKDTree(xyz[:, :2])
    forward = Transformer.from_crs(4326, 6676, always_xy=True)
    inverse = Transformer.from_crs(6676, 4326, always_xy=True)

    def project(x, z):
        return forward.transform(LON + x / SCALE, LAT - z / 111320)

    buildings = [json.loads(line.strip().rstrip(",")) for line in DATA.read_text().splitlines()
                 if line.strip().startswith('{"id"')]
    roofs, audit = {}, {}
    for building in buildings:
        if not 3 <= building["heightMeters"] <= 30:
            continue
        outline = building["outline"]
        inset = Polygon(outline).buffer(-0.5)
        if inset.is_empty or inset.geom_type != "Polygon" or inset.area < 25:
            continue
        projected = Polygon([project(*p) for p in inset.exterior.coords])
        center = np.array(projected.centroid.coords[0])
        radius = max(np.linalg.norm(np.array(p) - center) for p in projected.exterior.coords)
        data = xyz[tree.query_ball_point(center, radius)]
        data = data[contains_xy(projected, data[:, 0], data[:, 1])]
        expected = building["solidBaseElevationMeters"] + building["heightMeters"]
        data = data[np.abs(data[:, 2] - expected) <= 4]
        if len(data) < 80:
            continue
        lon, lat = inverse.transform(data[:, 0], data[:, 1])
        xy = np.column_stack([(lon - LON) * SCALE, (LAT - lat) * 111320])
        result = classify(outline, xy, data[:, 2] - expected, building)
        if result:
            key = str(building["id"])
            roofs[key], audit[key] = result
    output = ("// 静岡県 VIRTUAL SHIZUOKA 2021 点群を加工。CC BY 4.0。\n"
              "// scripts/derive-shizuoka-building-roofs.py で再生成する。\n"
              "export interface ObservedBuildingRoof {\n"
              "  center: readonly [number, number]; offset: number; slopeX: number; slopeZ: number\n}\n"
              "export const SHIZUOKA_BUILDING_ROOFS: Readonly<Record<number, ObservedBuildingRoof>> = "
              + json.dumps(roofs, ensure_ascii=False, indent=2) + "\n")
    report = json.dumps(audit, ensure_ascii=False, indent=2) + "\n"
    if args.check:
        if OUTPUT.read_text() != output or AUDIT.read_text() != report:
            raise SystemExit("屋根照合結果が再生成結果と一致しません")
    else:
        OUTPUT.write_text(output)
        AUDIT.write_text(report)
    print(f"点群照合済み屋根 {len(roofs)}棟")


if __name__ == "__main__":
    main()
