import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../nihondaira-world/node_modules/three/build/three.module.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export * from './roadsidePullout'
    export * from './roadsidePulloutData'
    export { getRoadsideParkingHeight } from './roadsideParking'
    export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
    export { getRoadCrossfallHeight } from './roadCrossfall'
    export { ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
    export { createRouteSegmentIndex } from './routeSpatialIndex'
    export { getRoadSurfaceWidthAtDistance } from './constants'
    export { hasGuardrailCollisionAt, hasGuardrailAt } from './roadFixtures'
    export { getGuardrailCenter } from './guardrailGeometry'
  ` },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const geometry = d.createRoadsidePulloutGeometry(points, index)
const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal')
const mesh = new Mesh(geometry, new MeshBasicMaterial())
mesh.updateMatrixWorld()
const ray = new Raycaster(), down = new Vector3(0, -1, 0), origin = new Vector3()
const { from, to, side } = d.ROADSIDE_PULLOUT
let maxGroundError = 0, maxStep = 0
for (let i = 0; i < positions.count; i++) {
  const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
  const row = Math.floor(i / 13), column = i % 13
  assert.ok(normals.getY(i) > 0 && Number.isFinite(y), '面の向き・高さ')
  assert.ok(d.isNearRoadsidePullout(x, z, 0.02), `植生除外範囲 ${i} / ${row} / ${column}`)
  const ground = d.getRoadsideParkingHeight(x, z, points, index)
  const error = y - ground
  assert.ok(error >= -0.06 && error <= 0.041, '地表との段差')
  maxGroundError = Math.max(maxGroundError, Math.abs(error))
  if (row > 0) maxStep = Math.max(maxStep, Math.abs(y - positions.getY(i - 13)))
  if (column === 0) {
    const station = from + row / 4, road = d.getRoadRenderPointAtDistance(station, points)
    const offset = (d.getRoadSurfaceWidthAtDistance(station) / 2 - 0.12) * side
    const roadHeight = road.y + d.ROAD_SURFACE_Y_OFFSET_METERS + d.getRoadCrossfallHeight(offset, station)
    assert.ok(Math.abs(y - roadHeight - 0.002) < 0.0001, '本線との接合高')
  }
}
assert.ok(maxStep < 0.12, '長手方向の段差')
assert.equal(d.getRoadsidePulloutWidth(from), 0)
assert.equal(d.getRoadsidePulloutWidth(to), 0)
assert.ok(d.getRoadsidePulloutWidth(2278) >= 3)
for (let s = from + 0.01; s < to; s += 0.25) {
  assert.equal(d.hasGuardrailCollisionAt(s, side), false, '本線側の柵が拡幅部を塞いでいます')
  assert.equal(d.hasGuardrailCollisionAt(s, -side), true, '反対側の柵')
  const p = d.getRoadsidePulloutPoint(s, d.getRoadSurfaceWidthAtDistance(s) / 2 + d.getRoadsidePulloutWidth(s) / 2, points)
  origin.set(p.x, 200, p.z); ray.set(origin, down)
  assert.ok(ray.intersectObject(mesh).length > 0, '拡幅部の穴')
}
const barrier = d.createRoadsidePulloutBarrier(points, index)
assert.equal(barrier.length, (to - from) * 2)
const endpoint = (station) => {
  const i = points.findIndex(p => p.distanceMeters === station)
  return d.getGuardrailCenter(points, i, side)
}
for (const [station, segment] of [[from, barrier[0]], [to, barrier.at(-1)]]) {
  const p = endpoint(station)
  assert.ok(Math.hypot(p.x - segment.position[0], p.z - segment.position[2]) < 0.3, '柵の接続')
}
const midpoint = barrier[Math.floor(barrier.length / 2)].position
const projection = d.getRoadsidePulloutPoint(2281, d.getRoadSurfaceWidthAtDistance(2281) / 2 + d.getRoadsidePulloutWidth(2281) + 2, points)
assert.ok(Math.hypot(midpoint[0] - projection.x, midpoint[2] - projection.z) < 0.5, '拡幅外縁から2mの柵')
geometry.dispose(); mesh.material.dispose()
console.log(`路端拡幅検証成功: ${from}〜${to}m / 最大幅 ${Math.max(...d.ROADSIDE_PULLOUT.widths.map(p => p[1]))}m / 地表差 ${maxGroundError.toFixed(3)}m`)
