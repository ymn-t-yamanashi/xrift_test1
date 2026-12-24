import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './guardrailGeometry'; export { ROAD_RENDER_POINTS } from './roadGeometry';
    export { hasGuardrailAt, hasGuardrailCollisionAt, hasVirtualGuardrailAt,
      GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS } from './roadFixtures'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS
for (const [spacing, barrier] of [[1, d.hasGuardrailAt], [2, d.hasGuardrailCollisionAt]]) {
  let count = 0, segments = 0, maxHorizontal = 0, maxVertical = 0
  for (const side of [-1, 1]) {
    const samples = d.getGuardrailSampleIndices(points, side, spacing, barrier)
    for (let k = 1; k < samples.length; k++) {
      const a = samples[k - 1], b = samples[k]
      const station = (points[a].distanceMeters + points[b].distanceMeters) / 2
      if (!barrier(station, side)) continue
      segments++
      const clearance = d.hasVirtualGuardrailAt(station, side)
        ? d.VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS : d.GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
      const start = d.getGuardrailCenter(points, a, side, clearance), end = d.getGuardrailCenter(points, b, side, clearance)
      const dx = end.x - start.x, dz = end.z - start.z
      for (let i = a + 1; i < b; i++) {
        if (spacing === 2) assert.equal(d.hasVirtualGuardrailAt(points[i].distanceMeters, side),
          d.hasVirtualGuardrailAt(station, side), '物理柵と仮想柵の切替をまたいでいます ' + points[i].distanceMeters)
        const center = d.getGuardrailCenter(points, i, side, clearance)
        const t = Math.max(0, Math.min(1, ((center.x - start.x) * dx + (center.z - start.z) * dz) / (dx * dx + dz * dz || 1)))
        const horizontal = Math.hypot(center.x - start.x - dx * t, center.z - start.z - dz * t)
        const vertical = Math.abs(center.y - (start.y + (end.y - start.y) * t))
        assert.ok(horizontal <= 0.025001 && vertical <= 0.005001,
          `防護柵の補間誤差 ${points[i].distanceMeters}m / ${horizontal}m / ${vertical}m`)
        maxHorizontal = Math.max(maxHorizontal, horizontal)
        maxVertical = Math.max(maxVertical, vertical)
        count++
      }
    }
  }
  assert.ok(count > 50000 && segments < 15000, `防護柵 ${spacing}m基準 / ${segments}区間 / ${count}点`)
  console.log(`防護柵断面検証成功: ${spacing}m基準 / ${segments}区間 / ${count}点 / 平面最大 ${maxHorizontal.toFixed(4)}m・高さ最大 ${maxVertical.toFixed(4)}m`)
}
