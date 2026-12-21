#!/usr/bin/env python3
"""山頂手前の白線候補を静岡県オルソ画像で再照合する。"""
import argparse
import json
from pathlib import Path
import re
import subprocess
from statistics import median

from shizuoka_ortho import OrthoSampler, ROOT


def rendered_frames():
    # 描画中心と法線を使い、路線元データからの水平補正も含める。
    code = """
      import { build } from './nihondaira-world/node_modules/esbuild/lib/main.js'
      const b = await build({stdin: {contents: "export { ROAD_RENDER_POINTS, getRoadCorridorNormal } from './roadGeometry'",
        resolveDir: process.cwd() + '/nihondaira-world/src'}, bundle: true, format: 'esm', platform: 'node', write: false})
      const d = await import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].contents).toString('base64'))
      const p = d.ROAD_RENDER_POINTS
      console.log(JSON.stringify(p.flatMap((v, i) => {
        if (v.distanceMeters < 6359 || v.distanceMeters > 6560) return []
        const n = d.getRoadCorridorNormal(p, i)
        return [[Math.round(v.distanceMeters * 10), v.x, v.z, n.x, n.z]]
      })))
    """
    output = subprocess.check_output(["node", "--input-type=module", "-e", code], cwd=ROOT)
    return {row[0]: row[1:] for row in json.loads(output)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--fetch", action="store_true", help="不足する公開データを取得する")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    frames = rendered_frames()
    source = (ROOT / "nihondaira-world/src/roadFixtures.ts").read_text()
    solids = source.split("export const OBSERVED_WHITE_SOLID_CENTERLINES = [")[1].split("] as const")[0]
    solids = [tuple(map(float, m)) for m in re.findall(
        r"fromDistanceMeters: ([\d.]+), toDistanceMeters: ([\d.]+), widthMeters: [\d.]+, lateralOffsetMeters: (-?[\d.]+), endLateralOffsetMeters: (-?[\d.]+)", solids)]

    def contrast(station, offset):
        x, z, nx, nz = frames[round(station * 10)]
        def brightness(lateral):
            return min(ortho.sample_xy(x + nx * lateral, z + nz * lateral))
        return brightness(offset) - (brightness(offset - 0.5) + brightness(offset + 0.5)) / 2

    scores = []
    for start, end, a, b in solids:
        for station in range(int(start) + 1, int(end), 2):
            offset = a + (b - a) * (station - start) / (end - start)
            scores.append(contrast(station, offset))
    if len(scores) < 40 or median(scores) < 20:
        raise SystemExit("白い連続線候補の画像照合差が不足しています")
    print(f"白い連続線候補 {len(scores)}点 / 局所明度差中央値 {median(scores):.1f}")
    fragments = source.split("export const OBSERVED_SUMMIT_WHITE_FRAGMENTS = [")[1].split("] as const")[0]
    fragments = [tuple(map(float, m)) for m in re.findall(r"\[([\d.]+), ([\d.]+), (-?[\d.]+)\]", fragments)]
    fragment_scores = [contrast(round((a + b) / 2, 1), offset) for a, b, offset in fragments]
    print(f"白線断片候補 {len(fragment_scores)}点 / 局所明度差中央値 {median(fragment_scores):.1f}")


if __name__ == "__main__":
    main()
