import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './guardrailGeometry'; export * from './geometryVisibility';
      export * from './roadFixtures'; export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'; export * from 'three'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const result = m.createGuardrailGeometry(m.ROAD_RENDER_POINTS, true)
const full = result.standard.getIndex()
const triangles = new Set()
const key = (index, i) => `${index.getX(i)},${index.getX(i + 1)},${index.getX(i + 2)}`
for (let i = 0; i < full.count; i += 3) {
  const k = key(full, i)
  assert.ok(!triangles.has(k), '近景に重複三角形があります')
  triangles.add(k)
}
let nearCount = 0, farCount = 0
for (const { geometry, distant } of result.cells) {
  const near = geometry.getIndex(), far = distant.getIndex()
  assert.equal(geometry.getAttribute('position'), result.standard.getAttribute('position'))
  assert.equal(distant.getAttribute('normal'), result.standard.getAttribute('normal'))
  assert.equal(geometry.boundingBox, distant.boundingBox)
  const vertices = new Set()
  for (let i = 0; i < near.count; i += 3) {
    assert.ok(triangles.delete(key(near, i)), '近景の面が元の形状と一致しません')
    for (let j = 0; j < 3; j++) vertices.add(near.getX(i + j))
  }
  for (let i = 0; i < far.count; i++) assert.ok(vertices.has(far.getX(i)), '遠景に区画外の頂点があります')
  nearCount += near.count / 3
  farCount += far.count / 3
}
assert.equal(triangles.size, 0, '近景の面が欠落しています')
assert.ok(farCount < nearCount * 0.35, '遠景の面数削減が不足しています')

// 二山形の断面を2点ごとに補間した場合の最大深さの差を確認する。
let maxError = 0
for (let i = 0; i <= 800; i++) {
  const p = i / 100
  const a = Math.min(6, Math.floor(p / 2) * 2), t = (p - a) / 2
  const depth = m.GUARDRAIL_GEOMETRY.beamCorrugationDepthMeters * Math.sin(Math.PI * 2 * p / 8) ** 2
  const approx = m.GUARDRAIL_BEAM_PROFILE[a].depthMeters * (1 - t)
    + m.GUARDRAIL_BEAM_PROFILE[a + 2].depthMeters * t
  maxError = Math.max(maxError, Math.abs(depth - approx))
}
assert.ok(maxError < 0.011, `遠景断面差 ${maxError}`)

const group = new m.Group(), mesh = new m.Mesh(result.cells[0].geometry)
group.add(mesh)
group.updateMatrixWorld()
const center = mesh.geometry.boundingBox.getCenter(new m.Vector3())
const camera = new m.PerspectiveCamera(60, 1, 0.1, 1000)
const visibility = m.createGeometryVisibility(new Map([[mesh.geometry, result.cells[0].distant]]), m.GUARDRAIL_LOD_DISTANCE_METERS)
camera.position.copy(center)
camera.updateMatrixWorld()
visibility.update(group, camera, false)
assert.equal(mesh.geometry, result.cells[0].geometry)
camera.position.y += 200
camera.updateMatrixWorld()
visibility.update(group, camera, false)
assert.equal(mesh.geometry, result.cells[0].distant)
const nearEye = new m.PerspectiveCamera()
nearEye.position.copy(center)
nearEye.updateMatrixWorld()
visibility.update(group, new m.ArrayCamera([camera, nearEye]), true)
assert.equal(mesh.geometry, result.cells[0].geometry, '片眼が近い場合は近景が必要です')
camera.position.set(center.x, center.y, center.z + 200)
camera.updateMatrixWorld()
visibility.update(group, camera, false, false)
assert.equal(mesh.visible, true, '視野外の柵も影を投じられる必要があります')

const routeGroup = new m.Group()
for (const cell of result.cells) routeGroup.add(new m.Mesh(cell.geometry))
routeGroup.updateMatrixWorld()
const routeVisibility = m.createGeometryVisibility(
  new Map(result.cells.map(cell => [cell.geometry, cell.distant])), m.GUARDRAIL_LOD_DISTANCE_METERS,
)
const samples = []
for (const station of [1200, 3200, 4215, 5920, 6848]) {
  const point = m.getRoadRenderPointAtDistance(station), ahead = m.getRoadRenderPointAtDistance(station + 18)
  camera.position.set(point.x, point.y + 1.65, point.z)
  camera.lookAt(ahead.x, ahead.y + 1.4, ahead.z)
  camera.updateMatrixWorld()
  routeVisibility.update(routeGroup, camera, false)
  let before = 0, after = 0, draws = 0
  for (const [i, child] of routeGroup.children.entries()) {
    if (!child.visible) continue
    draws++
    before += result.cells[i].geometry.getIndex().count / 3
    after += child.geometry.getIndex().count / 3
  }
  assert.ok(after <= before)
  samples.push(`${station}m ${before}→${after}面/${draws}区画`)
}
console.log(`防護柵LOD検証成功: ${result.cells.length}区画 / 近景${nearCount}面 / 遠景${farCount}面 / 断面差最大${maxError.toFixed(4)}m`)
console.log(samples.join(' / '))
for (const cell of result.cells) { cell.geometry.dispose(); cell.distant.dispose() }
result.standard.dispose()
result.weathered.dispose()
