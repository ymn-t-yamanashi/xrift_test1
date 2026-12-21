#!/usr/bin/env python3
"""公開道路区域とオルソ画像で確認した路端の舗装帯を生成する。Shapely 2 が必要。"""
import argparse
import json
import subprocess
from pathlib import Path

from shapely.geometry import LineString, Polygon

ROOT = Path(__file__).resolve().parents[1]
SOURCE_ID = "tran_0396c999-2b5e-40e6-886f-ce454922bf08:0"
START, END = 6405, 6463


def smooth(value):
    t = max(0, min(1, value))
    return t * t * (3 - 2 * t)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    rows = json.loads(subprocess.check_output([
        "node", str(ROOT / "scripts/export-junction-reference.mjs"), str(START), str(END), "--corridor"
    ]))
    frames = {round(r[0], 1): r for r in rows}
    data = (ROOT / "nihondaira-world/src/plateauRoadAreaData.ts").read_text()
    areas = [json.loads(line.strip().rstrip(",")) for line in data.splitlines() if line.startswith("  {")]
    area = next(a for a in areas if a["id"] == SOURCE_ID)
    polygon = Polygon(area["rings"][0], area["rings"][1:])
    widths = []
    for station in [START, *range(START + 1, END, 2), END]:
        _, x, z, nx, nz, half = frames[station]
        ray = LineString([(x, z), (x - nx * 20, z - nz * 20)])
        section = polygon.intersection(ray)
        if section.geom_type != "LineString" or section.is_empty:
            raise ValueError(f"道路区域の横断が不連続です {station}m")
        outer = max(((px - x) ** 2 + (pz - z) ** 2) ** 0.5 for px, pz in section.coords)
        # 区域境界には植生も含まれるため余白を取り、画像で確認した両端をなだらかにつなぐ。
        width = max(0, outer - half - 0.8) * smooth((station - START) / 9) * smooth((END - station) / 3)
        widths.append([station, round(width, 3)])
    output = ("// 静岡市PLATEAU道路区域と静岡県2021年オルソ画像を参考にした舗装帯。\n"
              "// 境界・材質は推定。再生成は scripts/derive-plateau-road-verge.py。\n"
              f"export const ROAD_VERGE = {{ from: {START}, to: {END}, side: -1, widths: [\n"
              + "".join(f"  [{s}, {w}],\n" for s, w in widths)
              + "] } as const\n")
    target = ROOT / "nihondaira-world/src/roadVergeData.ts"
    if args.check:
        if target.read_text() != output:
            raise SystemExit("舗装帯の生成結果が一致しません")
    else:
        target.write_text(output)
    print(f"舗装帯 {len(widths)}断面 / 最大拡幅 {max(w for _, w in widths):.2f}m")


if __name__ == "__main__":
    main()
