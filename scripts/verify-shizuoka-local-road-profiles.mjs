import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: { contents: `
  export { ROAD_CENTERLINE_POINTS } from './route'
  export { ROAD_RENDER_POINTS, createRoadRenderPoints, smoothRoadHorizontalAlignment,
    getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'
  export { getRoadWidthAtDistance, getCensusRoadWidthAtDistance } from './constants'
  export { LOCAL_ROAD_SPANS, LOCAL_ROAD_CENTERS } from './observedRoadLocalProfiles'
`, resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
  bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const raw = d.ROAD_CENTERLINE_POINTS
const baseline = d.smoothRoadHorizontalAlignment(d.createRoadRenderPoints(raw.map(p => ({ ...p })), false))
const rawAt = s => {
  let lo = 0, hi = raw.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (raw[mid].distanceMeters <= s) lo = mid
    else hi = mid
  }
  const a = raw[lo], b = raw[hi], t = (s - a.distanceMeters) / (b.distanceMeters - a.distanceMeters)
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
}
const csv = await readFile(new URL('../docs/data/shizuoka-local-road-edges.csv', import.meta.url), 'utf8')
const rows = csv.trim().split('\n').slice(1).map(line => line.split(',').map(Number))
const ranges = [[1306, 1324], [2272, 2282], [2980, 3006]]
const error = (s, a, b, points, width) => {
  const start = rawAt(s - 0.5), end = rawAt(s + 0.5), origin = rawAt(s)
  const length = Math.hypot(end.x - start.x, end.z - start.z)
  const nx = -(end.z - start.z) / length, nz = (end.x - start.x) / length
  const p = d.getRoadRenderPointAtDistance(s, points), n = d.getRoadCorridorNormalAtDistance(points, s)
  const center = (p.x - origin.x) * nx + (p.z - origin.z) * nz
  const half = (width / 2 - 0.18) * (n.x * nx + n.z * nz)
  return { center: (center - (b - a) / 2) ** 2, width: (2 * half - a - b) ** 2,
    lines: (center - half + a) ** 2 + (center + half - b) ** 2 }
}
for (const [first, last] of ranges) for (const phase of ['odd', 'half']) {
  const samples = rows.filter(([s, , , qa, qb]) => s >= first && s <= last && Math.min(qa, qb) >= 25
    && (phase === 'odd' ? s % 2 === 1 : s % 1 === 0.5))
  assert.ok(samples.length >= 4, `${first}m / ${phase} の照合不足`)
  const before = { center: 0, width: 0, lines: 0 }, after = { center: 0, width: 0, lines: 0 }
  for (const [s, a, b] of samples) {
    const old = error(s, a, b, baseline, d.getCensusRoadWidthAtDistance(s))
    const next = error(s, a, b, d.ROAD_RENDER_POINTS, d.getRoadWidthAtDistance(s))
    for (const k of Object.keys(before)) { before[k] += old[k]; after[k] += next[k] }
  }
  assert.ok(after.lines < before.lines && after.width < before.width && after.center < before.center,
    `${first}m / ${phase} の補正が改善していません`)
  const rmse = k => [before[k], after[k]].map(v => Math.sqrt(v / samples.length).toFixed(3)).join('→')
  console.log(`${first}〜${last}m ${phase} ${samples.length}断面 / 白線位置RMSE ${rmse('lines')}m / 幅 ${rmse('width')}m`)
}
for (const [first, last] of ranges) {
  const samples = rows.filter(([s, , , qa, qb]) => s > first - 10 && s < last + 10
    && (s < first || s > last) && s % 1 === 0.5 && Math.min(qa, qb) >= 25)
  let before = 0, after = 0
  for (const [s, a, b] of samples) {
    before += error(s, a, b, baseline, d.getCensusRoadWidthAtDistance(s)).lines
    after += error(s, a, b, d.ROAD_RENDER_POINTS, d.getRoadWidthAtDistance(s)).lines
  }
  if (samples.length) {
    assert.ok(after <= before, `${first}m の接続部で白線位置が悪化しています`)
    console.log(`${first}m 接続部 ${samples.length}断面 / 白線位置RMSE ${[before, after].map(v => Math.sqrt(v / samples.length).toFixed(3)).join('→')}m`)
  }
}
for (const spans of [d.LOCAL_ROAD_SPANS, d.LOCAL_ROAD_CENTERS]) for (const section of spans) {
  assert.ok(section[0][1] === null || section[0][1] === 0)
  assert.ok(section.at(-1)[1] === null || section.at(-1)[1] === 0)
}
