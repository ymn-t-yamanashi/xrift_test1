import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const baseline = JSON.parse(await readFile(new URL('./fixtures/terrain-relief-baseline.json', import.meta.url), 'utf8'))
const bundle = await build({
  stdin: {
    contents: `
      export * from './terrainHeight'
      export * from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
assert.ok(baseline.samples.length >= 90)
let maxError = 0
for (const { station, offset, height } of baseline.samples) {
  const p = d.getRoadRenderPointAtDistance(station)
  const x = p.x + Math.cos(p.heading) * offset, z = p.z - Math.sin(p.heading) * offset
  const actual = d.getTerrainHeight(x, z, points, index).height
  const error = Math.abs(actual - height)
  maxError = Math.max(maxError, error)
  assert.ok(error <= 0.01, `従来の起伏と不一致 ${station}m / 横断${offset}m: ${actual}m（基準${height}m）`)
}
const rise = points[points.length - 1].y - points[0].y
assert.ok(Math.abs(rise - 217.49843) < 0.001, '道路全体の高低差が変わっています')
console.log(`起伏保持検証成功: ${baseline.sourceCommit} 基準${baseline.samples.length}点 / 最大差${maxError.toFixed(4)}m / 道路高低差${rise.toFixed(2)}m`)
