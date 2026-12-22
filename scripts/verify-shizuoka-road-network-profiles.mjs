import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export { ROAD_CENTERLINE_POINTS } from './route'
    export { ROAD_RENDER_POINTS, createRoadRenderPoints, smoothRoadHorizontalAlignment,
      getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'
    export * from './constants'
    export * from './observedRoadNetworkProfiles'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const baseline = d.smoothRoadHorizontalAlignment(d.createRoadRenderPoints(d.ROAD_CENTERLINE_POINTS.map(p => ({ ...p })), false))
const raw = d.ROAD_CENTERLINE_POINTS
const rawPoint = s => {
  let lo = 0, hi = raw.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (raw[mid].distanceMeters <= s) lo = mid
    else hi = mid
  }
  const a = raw[lo], b = raw[hi], t = (s - a.distanceMeters) / (b.distanceMeters - a.distanceMeters)
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
}
const valid = ([s, a, b, q]) => q >= 20 && Math.abs((b - a) / 2) <= 0.9
  && Math.abs(a + b - (s >= 5719 ? 6.64 : 5.64)) <= 1.2
const sections = [[25, 85, false], [1005, 1045, false], [2085, 2115, true], [2170, 2225, true],
  [4420, 4495, true], [5020, 5070, true]]
const errors = (s, a, b, points, width) => {
  const before = rawPoint(s - 0.5), after = rawPoint(s + 0.5), origin = rawPoint(s)
  const length = Math.hypot(after.x - before.x, after.z - before.z)
  const nx = -(after.z - before.z) / length, nz = (after.x - before.x) / length
  const p = d.getRoadRenderPointAtDistance(s, points), n = d.getRoadCorridorNormalAtDistance(points, s)
  const center = (p.x - origin.x) * nx + (p.z - origin.z) * nz
  const half = (width / 2 - 0.18) * (n.x * nx + n.z * nz)
  return { center: (center - (b - a) / 2) ** 2, width: (width - 0.36 - a - b) ** 2,
    lines: (center - half + a) ** 2 + (center + half - b) ** 2 }
}
for (const split of ['holdout', 'audit']) {
  const csv = await readFile(new URL(`../docs/data/shizuoka-road-network-${split}.csv`, import.meta.url), 'utf8')
  const rows = csv.trim().split('\n').slice(1).map(line => line.split(',').map(Number)).filter(valid)
  for (const [first, last, center] of sections) {
    const samples = rows.filter(([s]) => s > first + 2 && s < last - 2)
    assert.ok(samples.length >= 5, `照合断面不足 ${first}m / ${split}`)
    const before = { center: 0, width: 0, lines: 0 }, after = { center: 0, width: 0, lines: 0 }
    for (const [s, a, b] of samples) {
      const old = errors(s, a, b, baseline, d.getCensusRoadWidthAtDistance(s))
      const next = errors(s, a, b, d.ROAD_RENDER_POINTS, d.getRoadWidthAtDistance(s))
      for (const key of Object.keys(before)) { before[key] += old[key]; after[key] += next[key] }
    }
    assert.ok(after.width < before.width, `幅が改善していません ${first}m / ${split}`)
    if (center) assert.ok(after.center < before.center, `中心が改善していません ${first}m / ${split}`)
    assert.ok(after.lines < before.lines, `白線位置が改善していません ${first}m / ${split}`)
    const rmse = key => [before[key], after[key]].map(v => Math.sqrt(v / samples.length).toFixed(2)).join('→')
    console.log(`${split} ${first}〜${last}m ${samples.length}断面 / 幅 ${rmse('width')}m / 中心 ${rmse('center')}m / 白線位置 ${rmse('lines')}m`)
  }
}
for (const section of [...d.NETWORK_ROAD_SPANS, ...d.NETWORK_ROAD_CENTERS]) {
  assert.ok(section[0][1] === null || section[0][1] === 0)
  assert.ok(section.at(-1)[1] === null || section.at(-1)[1] === 0)
}
