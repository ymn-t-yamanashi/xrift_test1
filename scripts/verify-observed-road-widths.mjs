import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './observedRoadWidths'; export * from './constants';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export { getGuardrailCenter } from './guardrailGeometry';
    export { GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS } from './roadFixtures'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const csv = await readFile(new URL('../docs/data/shizuoka-ortho-road-widths.csv', import.meta.url), 'utf8')
const rows = csv.trim().split('\n').slice(1).map(line => line.split(',').map(Number))
assert.equal(rows.length, 57)
let baselineError = 0, observedError = 0
for (const [station, negative, positive, score] of rows) {
  assert.ok(score >= 25 && Math.abs(negative - positive) <= 1.6)
  const span = negative + positive
  baselineError += (d.getCensusRoadWidthAtDistance(station) - 0.36 - span) ** 2
  observedError += (d.getRoadWidthAtDistance(station) - 0.36 - span) ** 2
}
assert.ok(observedError < baselineError * 0.35, '白線間隔への近似が改善していません')

for (const section of d.OBSERVED_ROAD_LINE_SPANS) {
  for (const [station, span] of section) {
    const width = d.getRoadWidthAtDistance(station)
    assert.ok(Math.abs(width - (span === null ? d.getCensusRoadWidthAtDistance(station) : span + 0.36)) < 1e-8)
    assert.ok(Math.abs(d.getRoadWidthAtDistance(station - 0.00001)
      - d.getRoadWidthAtDistance(station + 0.00001)) < 0.0001, '幅の不連続 ' + station + 'm')
  }
  for (let s = section[0][0]; s <= section.at(-1)[0]; s += 0.1) {
    const width = d.getRoadWidthAtDistance(s)
    assert.ok(width >= 5.5 && width <= 9.5, '幅の範囲外 ' + s + 'm')
  }
}
for (const station of [0, 1000, 3000, 4000, 5700, 6000, 6900]) {
  assert.equal(d.getRoadWidthAtDistance(station), d.getCensusRoadWidthAtDistance(station))
}

// 幅の補正にガードレールも追従することを確認する。
for (const station of [140, 2000, 3625, 4800, 6425]) {
  const index = d.ROAD_RENDER_POINTS.findIndex(p => Math.abs(p.distanceMeters - station) < 0.001)
  assert.ok(index >= 0)
  const p = d.ROAD_RENDER_POINTS[index]
  for (const side of [-1, 1]) {
    const rail = d.getGuardrailCenter(d.ROAD_RENDER_POINTS, index, side)
    const offset = Math.hypot(rail.x - p.x, rail.z - p.z)
    assert.ok(Math.abs(offset - (d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
      + d.GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS)) < 0.00001)
  }
}
console.log('道路幅検証成功: ' + rows.length + '断面 / 白線間隔RMSE '
  + Math.sqrt(baselineError / rows.length).toFixed(2) + '→'
  + Math.sqrt(observedError / rows.length).toFixed(2) + 'm')
