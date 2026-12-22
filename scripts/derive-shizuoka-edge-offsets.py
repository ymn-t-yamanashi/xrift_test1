#!/usr/bin/env python3
"""県オルソの路端白線候補から描画用の横位置補正を生成する。"""
import argparse
import bisect
import csv
import json
import math
import statistics
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "docs/data/shizuoka-edge-scores.csv"
OUTPUT = ROOT / "nihondaira-world/src/observedRoadEdgeOffsets.ts"
SECTIONS = [(1, 2290, 2350), (1, 2380, 2480), (-1, 3100, 3160), (-1, 3680, 3730),
            (-1, 4850, 4900), (-1, 5120, 5170), (1, 5550, 5600)]


def extract(cache, fetch):
    sys.dont_write_bytecode = True
    from shizuoka_ortho import OrthoSampler
    ortho = OrthoSampler(cache, fetch)
    code = """
      import { build } from './nihondaira-world/node_modules/esbuild/lib/main.js'
      const b = await build({ stdin: {
        contents: "export * from './roadGeometry'; export * from './constants'",
        resolveDir: process.cwd() + '/nihondaira-world/src'
      }, bundle: true, format: 'esm', write: false })
      const d = await import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].contents).toString('base64'))
      const rows = []
      for (const [side, a, b] of SECTIONS) for (let s = a; s <= b; s += 1.25) {
        const p = d.getRoadRenderPointAtDistance(s)
        const n = d.getRoadCorridorNormalAtDistance(d.ROAD_RENDER_POINTS, s)
        rows.push([s, side, p.x, p.z, n.x, n.z, d.getRoadWidthAtDistance(s) / 2 - 0.18])
      }
      console.log(JSON.stringify(rows))
    """.replace("SECTIONS", json.dumps(SECTIONS))
    rows = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", code], cwd=ROOT))
    scores = {}
    for s, side, x, z, nx, nz, base in rows:
        def lum(v):
            return min(ortho.sample_xy(x + nx * side * (base + v), z + nz * side * (base + v)))

        def score(v):
            return max(lum(v + d) for d in (-0.05, 0, 0.05)) - (lum(v - 0.4) + lum(v + 0.4)) / 2

        scores[(s, side)] = [round(score(i / 10), 1) for i in range(-5, 6)]
    return scores


def smooth(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def fit(scores, side, a, b):
    train = [s for s in range(a, b + 1, 5)]
    anchors = []
    for s in train:
        near = [t for t in train if abs(t - s) <= 10]
        values = [sum(scores[t, side][i] * math.exp(-0.5 * ((t - s) / 5) ** 2) for t in near)
                  for i in range(11)]
        best = max(range(11), key=lambda i: values[i] - abs(i - 5) * len(near) * 1.5)
        anchors.append((s, round((best - 5) / 10 * smooth(min(s - a, b - s) / 10), 3)))
    return anchors


def offset_at(anchors, s):
    i = min(len(anchors) - 2, max(0, bisect.bisect_right([p[0] for p in anchors], s) - 1))
    (a, x), (b, y) = anchors[i:i + 2]
    return x + (y - x) * (s - a) / (b - a)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--cache", type=Path, help="画像から再抽出してCSVと照合する")
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    with DATA.open() as f:
        scores = {(float(row[0]), int(row[1])): list(map(float, row[2:]))
                  for row in list(csv.reader(f))[1:]}
    if args.cache and extract(args.cache, args.fetch) != scores:
        raise SystemExit("画像から再抽出した白線候補がCSVと一致しません")
    sections = []
    for side, a, b in SECTIONS:
        anchors = fit(scores, side, a, b)
        sections.append((side, anchors))
        for phase in (1.25, 2.5, 3.75):
            pairs = []
            for (s, k), values in scores.items():
                if k != side or not a <= s <= b or s % 5 != phase:
                    continue
                u = offset_at(anchors, s) * 10 + 5
                i = max(0, min(9, math.floor(u)))
                t = max(0, min(1, u - i))
                pairs.append((values[5], values[i] * (1 - t) + values[i + 1] * t))
            before, after = (statistics.mean(v[i] for v in pairs) for i in (0, 1))
            print(f"{a}〜{b}m / 側 {side} / 位相 {phase} / 明度差 {before:.1f} → {after:.1f}")
            if after < before + 6:
                raise SystemExit("白線候補の対比改善が不足しています")
    source = ("// 静岡県2021年オルソの白線候補を加工。CC BY 4.0。\n"
              "// scripts/derive-shizuoka-edge-offsets.py で生成する。\n"
              "export const OBSERVED_ROAD_EDGE_OFFSETS: readonly { side: number; points: readonly (readonly [number, number])[] }[] = [\n")
    for side, anchors in sections:
        source += f"  {{ side: {side}, points: [" + ", ".join(f"[{s}, {v}]" for s, v in anchors) + "] },\n"
    source += """]\n
export const getObservedRoadEdgeOffset = (distance: number, side: number) => {
  const section = OBSERVED_ROAD_EDGE_OFFSETS.find(({ side: s, points }) =>
    s === side && distance > points[0][0] && distance < points[points.length - 1][0])
  if (!section) return 0
  const points = section.points
  let lo = 0, hi = points.length - 1
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (points[mid][0] <= distance) lo = mid
    else hi = mid
  }
  const [a, b] = [points[lo], points[hi]]
  const t = (distance - a[0]) / (b[0] - a[0])
  return a[1] * (1 - t) + b[1] * t
}
"""
    if args.check:
        if OUTPUT.read_text() != source:
            raise SystemExit("路端補正の生成結果が一致しません")
    else:
        OUTPUT.write_text(source)


if __name__ == "__main__":
    main()
