#!/usr/bin/env python3
"""国交省の道路交通センサスから池田日本平線の代表値を抽出する。"""
import argparse
import csv
import io
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
URL = "https://www.mlit.go.jp/road/census/r3/data/csv/kasyo22.csv"
IDS = ("22701010010", "22701010020")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, help="取得済みの静岡県CSV")
    args = parser.parse_args()
    if args.input:
        raw = args.input.read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=60) as response:
            raw = response.read()
    rows = {row["交通調査基本区間番号"]: row for row in csv.DictReader(io.StringIO(raw.decode("cp932")))}
    sections = []
    for section_id in IDS:
        row = rows[section_id]
        if row["路線名"] != "池田日本平線":
            raise ValueError("対象路線名が一致しません")
        sections.append({
            "id": section_id,
            "lengthKm": float(row["区間延長（ｋｍ）"]),
            "carriagewayWidthMeters": float(row["幅員構成／車道幅員（ｍ）"]),
            "roadwayWidthMeters": float(row["幅員構成／車道部幅員（ｍ）"]),
            "stoppingBandUpMeters": float(row["幅員構成／停車帯等幅員／上り（ｍ）"]),
            "stoppingBandDownMeters": float(row["幅員構成／停車帯等幅員／下り（ｍ）"]),
            "speedLimitKph": int(row["指定最高速度（ｋｍ／ｈ）"]),
        })
    content = ("// 国土交通省 令和3年度全国道路・街路交通情勢調査の代表断面値を加工。\n"
               f"// {URL}\n"
               "export const ROAD_CENSUS_SECTIONS = " + json.dumps(sections, ensure_ascii=False, indent=2) + " as const\n")
    (ROOT / "nihondaira-world/src/roadCensusData.ts").write_text(content, encoding="utf-8")
    print("池田日本平線の代表断面2区間を出力")


if __name__ == "__main__":
    main()
