import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { createGuardrailGeometry } from './guardrailGeometry'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { getRoadCorridorNormal } from './roadGeometry'
      export { GUARDRAIL_GEOMETRY } from './roadFixtures'
      export { OBSERVED_WEATHERED_GUARDRAIL, isWeatheredGuardrailAt, hasGuardrailAt } from './roadFixtures'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const section = data.OBSERVED_WEATHERED_GUARDRAIL
assert.equal(data.isWeatheredGuardrailAt(section.fromDistanceMeters - 0.01, section.side), false)
assert.equal(data.isWeatheredGuardrailAt(section.fromDistanceMeters, section.side), true)
assert.equal(data.isWeatheredGuardrailAt(section.toDistanceMeters, section.side), false)
assert.equal(data.isWeatheredGuardrailAt(section.fromDistanceMeters, -section.side), false)
for (let station = section.fromDistanceMeters; station < section.toDistanceMeters; station += 1) {
  assert.ok(data.hasGuardrailAt(station + 0.5, section.side))
}
const { standard, weathered } = data.createGuardrailGeometry(data.ROAD_RENDER_POINTS)
const standardUv = standard.getAttribute('uv')
assert.equal(standardUv.count, standard.getAttribute('position').count)
for (let i = 0; i < standardUv.count; i += 2) {
  assert.equal(standardUv.getX(i), standardUv.getX(i + 1))
  assert.equal(standardUv.getY(i), standardUv.getY(i + 1))
  assert.ok(standardUv.getY(i) >= -1e-6 && standardUv.getY(i) <= 1 + 1e-6)
}
const positions = weathered.getAttribute('position')
const uv = weathered.getAttribute('uv')
assert.equal(positions.count, uv.count)
assert.ok(positions.count < 200 && positions.count > 0)
assert.ok([...uv.array].every((value) => Number.isFinite(value) && value >= -1e-6 && value <= 1 + 1e-6))
assert.equal(standard.getIndex().count > 0, true)
assert.equal(weathered.getIndex().count, (section.toDistanceMeters - section.fromDistanceMeters) * 108)
assert.ok([...weathered.getAttribute('normal').array].every(Number.isFinite))
// 材質を分けた側面も、元の共有頂点と同じ法線を使用する。
const standardPositions = standard.getAttribute('position'), standardNormals = standard.getAttribute('normal')
const weatheredNormals = weathered.getAttribute('normal')
const key = (p, i) => `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`
const wanted = new Map()
for (let i = 0; i < positions.count; i++) wanted.set(key(positions, i), i)
const matched = new Set()
for (let i = 0; i < standardPositions.count; i++) {
  const j = wanted.get(key(standardPositions, i))
  if (j === undefined) continue
  if (Math.hypot(standardNormals.getX(i) - weatheredNormals.getX(j),
    standardNormals.getY(i) - weatheredNormals.getY(j), standardNormals.getZ(i) - weatheredNormals.getZ(j)) < 1e-6) matched.add(j)
}
assert.equal(matched.size, wanted.size, '材質境界の共有頂点が不足しています')

// 両端の端面は波形の薄板だけを閉じ、路線の外向きに面する。
const index = standard.getIndex(), road = data.ROAD_RENDER_POINTS
for (const [stationIndex, direction] of [[0, -1], [road.length - 1, 1]]) {
  const n = data.getRoadCorridorNormal(road, stationIndex), tx = n.z, tz = -n.x
  const origin = road[stationIndex]
  let capArea = 0, capTriangles = 0
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const p = ids.map(j => [standardPositions.getX(j), standardPositions.getY(j), standardPositions.getZ(j)])
    if (p.some(([x, , z]) => Math.abs((x - origin.x) * tx + (z - origin.z) * tz) > 0.0007)) continue
    const u = p[1].map((v, k) => v - p[0][k]), v = p[2].map((q, k) => q - p[0][k])
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    assert.ok((cross[0] * tx + cross[2] * tz) * direction > 0, '端面が内側を向いています')
    capArea += Math.hypot(...cross) / 2; capTriangles++
  }
  assert.equal(capTriangles, 32)
  const expectedArea = 2 * data.GUARDRAIL_GEOMETRY.beamHeightMeters * data.GUARDRAIL_GEOMETRY.beamThicknessMeters
  assert.ok(Math.abs(capArea - expectedArea) < expectedArea * 0.12, `端面の面積が薄板と一致しません ${capArea}`)
}
console.log(`防護柵材質検証成功: ${section.fromDistanceMeters}〜${section.toDistanceMeters}mの風化面と全線の材質座標`)
standard.dispose()
weathered.dispose()
