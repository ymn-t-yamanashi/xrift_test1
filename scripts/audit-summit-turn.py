#!/usr/bin/env python3
"""山頂の折返しを県オルソの舗装外周と照合する。Shapely 2が必要。"""
import json
import subprocess
import sys
from pathlib import Path

from shapely import union_all
from shapely.geometry import LineString, Polygon

sys.dont_write_bytecode = True
from summit_ortho_trace import summit_pavement

ROOT = Path(__file__).resolve().parents[1]
CODE = """
import { build } from './nihondaira-world/node_modules/esbuild/lib/main.js'
const b = await build({ stdin: {
  contents: "export * from './roadGeometry'; export * from './constants'",
  resolveDir: process.cwd() + '/nihondaira-world/src'
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].contents).toString('base64'))
const paths = [d.smoothRoadHorizontalAlignment(d.createRoadRenderPoints(undefined, false)), d.ROAD_RENDER_POINTS]
console.log(JSON.stringify(paths.map(points => points.flatMap((p, i) => {
  if (p.distanceMeters < 6625 || p.distanceMeters > 6660) return []
  const n = d.getRoadCorridorNormal(points, i), half = d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
  return [[p.x, p.z, n.x * half, n.z * half]]
}))))
"""


def main():
    paths = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", CODE], cwd=ROOT))
    pavement = summit_pavement()
    for label, rows in zip(("調整前", "調整後"), paths):
        edges = [[(x + nx, z + nz), (x - nx, z - nz)] for x, z, nx, nz in rows]
        strips = [Polygon([a[0], b[0], b[1], a[1]]).buffer(0) for a, b in zip(edges, edges[1:])]
        footprint = union_all(strips)
        outside = footprint.difference(pavement).area
        center_outside = LineString([(x, z) for x, z, _, _ in rows]).difference(pavement).length
        print(f"{label} 舗装外周外 {outside:.3f}m² / 中心線外 {center_outside:.3f}m")
        if label == "調整後":
            # 外周は画像からの概算。小さな境界誤差を許容する。
            if outside >= 0.5 or center_outside > 1e-6:
                raise SystemExit("県オルソの舗装外周との照合に失敗しました")


if __name__ == "__main__":
    main()
