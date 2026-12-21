#!/usr/bin/env python3
"""国交省 L03-b 2021年版の指定ZIPから道路周辺の土地利用メッシュを抽出する。"""
import argparse
import hashlib
import math
import re
import struct
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ORIGIN_LAT, ORIGIN_LON = 34.9812895, 138.4385976
CODES = {
    "0000": "?", "0100": "P", "0200": "A", "0500": "F", "0600": "W",
    "0700": "B", "0901": "R", "0902": "T", "1000": "O", "1100": "H",
    "1400": "S", "1500": "H", "1600": "G",
}


def mesh_code(row, col):
    """北緯×1200、(東経−100)×800 の整数格子から10桁コードへ変換する。"""
    return (f"{row // 800:02d}{col // 800:02d}"
            f"{row % 800 // 100}{col % 800 // 100}"
            f"{row % 100 // 10}{col % 100 // 10}"
            f"{row % 10}{col % 10}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path, help="公式の5238 JGD2011 ZIP")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--include-horizon", action="store_true", help="北側遠景の地形範囲も含める")
    args = parser.parse_args()
    route = (ROOT / "nihondaira-world/src/route.ts").read_text()
    section = route.split("export const ROAD_CENTERLINE_POINTS:", 1)[1].split("] as const", 1)[0]
    num = r"(-?[\d.]+)"
    points = [tuple(map(float, m)) for m in re.findall(
        rf"distanceMeters: {num}, x: {num}, y: {num}, z: {num}", section)]
    if len(points) < 1000:
        raise ValueError("道路中心線を読み取れません")
    lon_scale = 111320 * math.cos(math.radians(ORIGIN_LAT))
    lats = [ORIGIN_LAT - z / 111320 for _, x, y, z in points]
    lons = [ORIGIN_LON + x / lon_scale for _, x, y, z in points]
    # 地形の外縁と補間用の余白を含める。
    row0 = math.floor((min(lats) - 250 / 111320) * 1200)
    row1 = math.floor((max(lats) + 250 / 111320) * 1200)
    col0 = math.floor((min(lons) - 250 / lon_scale - 100) * 800)
    col1 = math.floor((max(lons) + 250 / lon_scale - 100) * 800)
    if args.include_horizon:
        # 遠景地形の外縁に加え、色と森林区分の補間に必要な隣接セルを含める。
        row1 = max(row1, math.floor((ORIGIN_LAT + 2230 / 111320) * 1200) + 1)
        col0 = min(col0, math.floor((ORIGIN_LON - 620 / lon_scale - 100) * 800) - 1)
        col1 = max(col1, math.floor((ORIGIN_LON + 3120 / lon_scale - 100) * 800) + 1)
    cells = {}
    with zipfile.ZipFile(args.archive) as archive:
        with archive.open("L03-b-21_5238.dbf") as dbf:
            header = dbf.read(32)
            count, header_size, record_size = struct.unpack_from("<IHH", header, 4)
            fields = []
            for _ in range((header_size - 33) // 32):
                field = dbf.read(32)
                fields.append((field[:11].split(b"\0")[0], field[16]))
            if fields != [(b"L03b_001", 10), (b"L03b_002", 4), (b"L03b_003", 8)] or record_size != 23:
                raise ValueError("DBFの属性形式が想定と異なります")
            dbf.read(1)
            for _ in range(count):
                record = dbf.read(record_size)
                if len(record) != record_size:
                    raise ValueError("DBFのレコードが不足しています")
                if record[:1] != b" ":
                    continue
                cells[record[1:11].decode("ascii")] = record[11:15].decode("ascii")
    rows = []
    for row in range(row0, row1 + 1):
        values = []
        for col in range(col0, col1 + 1):
            code = mesh_code(row, col)
            if code not in cells or cells[code] not in CODES:
                raise ValueError(f"未対応のメッシュまたは分類 {code}: {cells.get(code)}")
            values.append(CODES[cells[code]])
        rows.append("".join(values))
    digest = hashlib.sha256(args.archive.read_bytes()).hexdigest()
    output = [
        "// 国交省 国土数値情報 土地利用細分メッシュ 2021年版 L03-b（CC BY 4.0）を加工。",
        "// scripts/extract-land-use.py で生成。行は南から北、列は西から東。",
        f"// 元ZIP SHA-256: {digest}",
        f"export const LAND_USE_ROW_START = {row0}",
        f"export const LAND_USE_COL_START = {col0}",
        "export const LAND_USE_ROWS = [",
        *[f"  '{row}'," for row in rows],
        "] as const", "",
    ]
    args.output.write_text("\n".join(output))
    print(f"{len(rows)}行 × {len(rows[0])}列を出力")


if __name__ == "__main__":
    main()
