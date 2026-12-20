import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
    contents: `
      export * from './shizuokaTerrain'
      export * from './shizuokaRoadsideGrid'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { getRoadSurfaceWidthAtDistance } from './constants'
    `,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const samples = (await readFile(new URL('../docs/data/shizuoka-roadside-samples.csv', import.meta.url), 'utf8'))
  .trim().split('\n').slice(1).map(row => row.split(',').map(Number))
assert.ok(samples.length >= 1300)
const fineErrors = [], coarseErrors = []
for (const [x, z, source] of samples) {
  const fine = d.getShizuokaRoadsideGroundHeight(x, z), coarse = d.getShizuokaGroundHeight(x, z)
  assert.notEqual(fine, null, '道路周囲の2m格子に欠損があります')
  assert.notEqual(coarse, null)
  fineErrors.push(Math.abs(fine - source)); coarseErrors.push(Math.abs(coarse - source))
}
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length
const p95 = values => [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.95)]
assert.ok(mean(fineErrors) < mean(coarseErrors) * 0.8, '2m格子の照合誤差が十分減っていません')
assert.ok(p95(fineErrors) < p95(coarseErrors), '2m格子の95%点が改善していません')
assert.equal(d.getShizuokaRoadsideGroundHeight(-10000, -10000), null)
const route = d.ROAD_RENDER_POINTS
for (let station = 0; station < 6980; station += 50) {
  const p = d.getRoadRenderPointAtDistance(station)
  const half = d.getRoadSurfaceWidthAtDistance(station) / 2
  assert.notEqual(d.getShizuokaRoadsideGroundHeight(p.x, p.z), null)
  assert.equal(d.getShizuokaTerrainRelief(p.x, p.z, route, station, 0, half), 0)
}
console.log(`道路脇2m格子照合成功: ${samples.length}点 / 平均誤差 ${mean(coarseErrors).toFixed(3)}→${mean(fineErrors).toFixed(3)}m / 95%点 ${p95(coarseErrors).toFixed(3)}→${p95(fineErrors).toFixed(3)}m`)
