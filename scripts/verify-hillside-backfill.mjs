import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const load = async (previous) => {
  const bundle = await build({
    stdin: {
      contents: `export * from './terrainHillside'; export * from './terrainHeight';
        export * from './terrainShoulderSurface'; export * from './roadGeometry';
        export * from './routeSpatialIndex'; export * from './constants';
        export { OBSERVED_DRAINAGE_CHANNEL } from './roadFixtures'`,
      resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
    },
    bundle: true, platform: 'node', format: 'esm', write: false,
    plugins: previous ? [{
      name: 'previous-backfill',
      setup(builder) {
        builder.onLoad({ filter: /[/\\]terrainHillside\.ts$/ }, async ({ path }) => {
          const source = await readFile(path, 'utf8')
          assert.ok(source.includes('backfillRiseMeters: 1.8'))
          return { contents: source.replace('backfillRiseMeters: 1.8', 'backfillRiseMeters: 0'), loader: 'ts' }
        })
      },
    }] : [],
  })
  return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
}

const [before, after] = await Promise.all([load(true), load(false)])
const sample = (d, station, side, offset) => {
  const points = d.ROAD_RENDER_POINTS, index = d.getRouteSegmentIndex(points)
  const p = d.getRoadRenderPointAtDistance(station, points)
  const n = d.getRoadCorridorNormalAtDistance(points, station)
  const distance = d.getRoadSurfaceWidthAtDistance(station) / 2 + offset
  const x = p.x + n.x * distance * side, z = p.z + n.z * distance * side
  return (d.getTerrainShoulderSurfaceHeight(x, z, points, index)
    ?? d.getTerrainHeight(x, z, points, index).height) - p.y
}

let count = 0, minimumBackfill = Infinity, minimumDrainDepth = Infinity
for (let station = 3175; station <= 3235; station += 2) {
  const oldBack = sample(before, station, -1, 2)
  const newBack = sample(after, station, -1, 2)
  minimumBackfill = Math.min(minimumBackfill, newBack - oldBack)
  assert.ok(newBack - oldBack > 0.8, `擁壁背面の土が不足しています ${station}m`)
  const inner = sample(after, station, -1, 0.02)
  const middle = sample(after, station, -1, 0.17)
  const outer = sample(after, station, -1, 0.32)
  const depth = (inner + outer) / 2 - middle
  minimumDrainDepth = Math.min(minimumDrainDepth, depth)
  assert.ok(depth > 0.08, `排水溝が埋まっています ${station}m`)
  assert.ok(sample(after, station, -1, 0.77) < 1.0, `擁壁の天端が埋まっています ${station}m`)
  assert.equal(sample(after, station, 1, 2), sample(before, station, 1, 2), '反対側が変化しています')
  count++
}
for (const station of [3160, 3250, 4214, 6200]) {
  // 描画断面の補間による端部の微小な差を許容する。
  assert.ok(Math.abs(sample(after, station, -1, 2) - sample(before, station, -1, 2)) < 0.001,
    `対象外が変化しています ${station}m`)
}
console.log(`擁壁背面検証成功 ${count}断面 / 背面上昇最小 ${minimumBackfill.toFixed(2)}m / 排水溝深さ最小 ${minimumDrainDepth.toFixed(2)}m`)
