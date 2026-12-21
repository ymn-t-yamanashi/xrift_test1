import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './guardrailGeometry'; export * from './roadFixtures';
    export * from './roadGeometry'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS
const { standard, weathered } = d.createGuardrailGeometry(points)
const positions = standard.getAttribute('position'), normals = standard.getAttribute('normal')
const profileSize = d.GUARDRAIL_BEAM_PROFILE.length, stride = profileSize * 2 + 4
for (const side of [-1, 1]) {
  const center = d.getGuardrailCenter(points, 0, side)
  const bottomY = center.y - d.GUARDRAIL_GEOMETRY.beamHeightMeters / 2
  let start = -1
  for (let i = 0; i < positions.count; i++) {
    if (Math.hypot(positions.getX(i) - center.x, positions.getY(i) - bottomY, positions.getZ(i) - center.z) < 0.0008) {
      start = i; break
    }
  }
  assert.ok(start >= 0, '先頭断面が見つかりません')
  const samples = d.getGuardrailSampleIndices(points, side, d.GUARDRAIL_BEAM_SAMPLE_SPACING_METERS)
  let count = 0, minEdgeY = 1, minFront = 1
  for (let k = 0; k < samples.length - 1; k++) {
    const pointIndex = samples[k], next = samples[k + 1]
    if (!d.hasGuardrailAt((points[pointIndex].distanceMeters + points[next].distanceMeters) / 2, side)) continue
    const ring = start + k * stride
    const bottom = ring + profileSize * 2, top = bottom + 2
    const edgeY = Math.min(-normals.getY(bottom), -normals.getY(bottom + 1), normals.getY(top), normals.getY(top + 1))
    const n = d.getRoadCorridorNormal(points, pointIndex)
    const front = ring + (profileSize - 1) // 中央の表面頂点
    const frontDot = -side * (normals.getX(front) * n.x + normals.getZ(front) * n.z) / Math.hypot(n.x, n.z)
    minEdgeY = Math.min(minEdgeY, edgeY); minFront = Math.min(minFront, frontDot); count++
    assert.ok(edgeY > 0.85, `上下面の法線が不正 ${side} / ${points[pointIndex].distanceMeters}m / ${edgeY}`)
    assert.ok(frontDot > 0.75, `表面の法線が道路側を向いていません ${side} / ${points[pointIndex].distanceMeters}m / ${frontDot}`)
  }
  assert.ok(count > 1000)
  console.log(`防護柵法線 ${side}側 / ${count}区間 / 上下面Y最小 ${minEdgeY.toFixed(3)} / 表面方向最小 ${minFront.toFixed(3)}`)
}
standard.dispose(); weathered.dispose()
