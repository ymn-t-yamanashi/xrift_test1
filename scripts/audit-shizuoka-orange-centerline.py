#!/usr/bin/env python3
"""県オルソで4.2km付近の橙色中央線の横位置を照合する。"""
import argparse
import json
import statistics
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from shizuoka_ortho import OrthoSampler, ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    ortho = OrthoSampler(args.cache, args.fetch)
    code = """
      import { build } from './nihondaira-world/node_modules/esbuild/lib/main.js'
      const b = await build({ stdin: {
        contents: "export * from './roadGeometry'; export * from './observedOrangeCenterline'",
        resolveDir: process.cwd() + '/nihondaira-world/src'
      }, bundle: true, format: 'esm', write: false })
      const d = await import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].contents).toString('base64'))
      const rows = []
      for (let s = 4200.25; s < 4380; s += 0.5) {
        const p = d.getRoadRenderPointAtDistance(s)
        const n = d.getRoadCorridorNormalAtDistance(d.ROAD_RENDER_POINTS, s)
        rows.push([s, p.x, p.z, n.x, n.z, d.getObservedOrangeCenterlineOffset(s)])
      }
      console.log(JSON.stringify(rows))
    """
    rows = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", code], cwd=ROOT))
    scores = []
    for station, x, z, nx, nz, offset in rows:
        def luminance(u):
            return min(ortho.sample_xy(x + nx * u, z + nz * u))

        def contrast(u):
            return max(luminance(u + d) for d in (-0.05, 0, 0.05)) - (luminance(u - 0.45) + luminance(u + 0.45)) / 2

        scores.append((station, contrast(0), contrast(offset)))
    for phase in (0.25, 0.75):
        subset = [(a, b) for s, a, b in scores if s % 1 == phase]
        before, after = (statistics.mean(v[i] for v in subset) for i in (0, 1))
        print(f"標本位相 {phase}m / 旧明度差 {before:.2f} / 補正後 {after:.2f}")
        if after < before + 2:
            raise SystemExit("中央線の明度差改善が不足しています")


if __name__ == "__main__":
    main()
