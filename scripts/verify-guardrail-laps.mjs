import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './guardrailGeometry'; export * from './roadFixtures'; export * from './guardrailSurface';
      export { ROAD_RENDER_POINTS } from './roadGeometry'; export { ROUTE_LENGTH_METERS } from './route'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const geometry = d.createGuardrailLapGeometry()
const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal')
const uv = geometry.getAttribute('uv')
const weathered = d.createWeatheredGuardrailLapGeometry()
const weatheredUv = weathered.getAttribute('uv')
assert.equal(uv.count, positions.count)
assert.equal(weatheredUv.count, positions.count)
const thickness = d.GUARDRAIL_GEOMETRY.beamThicknessMeters
const half = d.GUARDRAIL_LAP_LENGTH_METERS / 2
let minZ = Infinity, maxZ = -Infinity
for (let i = 0; i < positions.count; i++) {
  const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
  assert.ok(Number.isFinite(x + y + z + normals.getX(i) + normals.getY(i) + normals.getZ(i)))
  assert.ok(Math.abs(y) <= d.GUARDRAIL_GEOMETRY.beamHeightMeters / 2 + 1e-6)
  assert.ok(x <= -thickness + 1e-6 && x >= -d.GUARDRAIL_GEOMETRY.beamCorrugationDepthMeters - 2 * thickness - 1e-6)
  assert.ok(Math.abs(uv.getY(i) - (y / d.GUARDRAIL_GEOMETRY.beamHeightMeters + 0.5)) < 1e-6)
  assert.ok(Math.abs(weatheredUv.getY(i) - uv.getY(i)) < 1e-6)
  assert.ok(Math.abs(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) - 1) < 1e-5)
  if (i < (d.GUARDRAIL_BEAM_PROFILE.length - 1) * 24 && i % 24 < 6) {
    assert.ok(Math.abs(uv.getX(i) - z / d.GUARDRAIL_SURFACE_PERIOD_METERS) < 1e-6)
    assert.ok(Math.abs(weatheredUv.getX(i) - (z / 8 + 0.5)) < 1e-6)
    assert.ok(normals.getX(i) < 0, '表面法線が道路側を向いていません')
  }
  minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z)
}
assert.ok(Math.abs(minZ + half) < 1e-6 && Math.abs(maxZ - half) < 1e-6)
const points = d.ROAD_RENDER_POINTS
const indices = new Map(points.map((p, i) => [p.distanceMeters, i]))
let count = 0, maxPitch = 0
for (const station of d.getGuardrailPostDistances(d.ROUTE_LENGTH_METERS)) {
  const i = indices.get(station)
  assert.notEqual(i, undefined)
  for (const side of [-1, 1]) {
    if (!d.hasGuardrailAt(station - half, side) || !d.hasGuardrailAt(station + half, side)) continue
    const { lap } = d.getGuardrailPostAssembly(points, i, side)
    const center = d.getGuardrailCenter(points, i, side)
    assert.ok(Math.hypot(lap.position[0] - center.x, lap.position[1] - center.y, lap.position[2] - center.z) < 1e-8)
    assert.ok(Number.isFinite(lap.pitch) && Math.abs(lap.pitch) < Math.PI / 2)
    maxPitch = Math.max(maxPitch, Math.abs(lap.pitch))
    count++
  }
}
assert.ok(count > 1000)
geometry.dispose()
weathered.dispose()
console.log(`防護柵の重なり検証成功 ${count}箇所、最大傾斜 ${(maxPitch * 180 / Math.PI).toFixed(2)}度`)
