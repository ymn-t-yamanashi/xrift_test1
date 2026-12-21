import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export * from './aerialCurveMarkings'
    export * from './aerialCurveMarkingsData'
    export { ROAD_RENDER_POINTS } from './roadGeometry'
    export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
    export { createRoadGeometry } from './roadMesh'
    export { getRoadSurfaceWidthAtDistance } from './constants'
    export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'
  ` },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const geometry = d.createAerialCurveMarkingGeometry(points, index)
const vertices = geometry.getAttribute('position'), triangles = geometry.getIndex()
const colors = geometry.getAttribute('color')
assert.equal(colors.itemSize, 4)
assert.equal(colors.count, vertices.count)
let minimumOpacity = 1, maximumOpacity = 0
for (let i = 0; i < colors.count; i++) {
  minimumOpacity = Math.min(minimumOpacity, colors.getW(i))
  maximumOpacity = Math.max(maximumOpacity, colors.getW(i))
}
assert.ok(Math.abs(minimumOpacity - 0.55) < 1e-5 && maximumOpacity === 1, '塗装の透過率が不正です')
const sections = [...d.AERIAL_CURVE_MARKINGS, ...d.AERIAL_YELLOW_CURVE_MARKINGS, ...d.AERIAL_RED_CURVE_MARKINGS]
const count = sections.reduce((n, s) => n + s.marks.length, 0)
assert.equal(count, 53)
let clearance = Infinity
for (let i = 0; i < vertices.count; i++) {
  const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i)
  assert.ok(Number.isFinite(x + y + z))
  const p = d.getNearestRouteProjection(x, z, points, index)
  clearance = Math.min(clearance, d.getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2 - p.nearestDistance)
}
assert.ok(clearance > 0.02, '山形表示が車道の外に出ています ' + clearance)
const material = new d.MeshBasicMaterial({ side: d.DoubleSide })
let error = 0, checks = 0
for (const section of sections) {
  const from = section.marks[0][0] - 5, to = section.marks.at(-1)[0] + 5
  const road = d.createRoadGeometry(points.filter(p => p.distanceMeters >= from && p.distanceMeters <= to))
  const mesh = new d.Mesh(road, material); mesh.updateMatrixWorld()
  const ray = new d.Raycaster(), down = new d.Vector3(0, -1, 0)
  for (let i = 0; i < triangles.count; i += 93) {
    const center = new d.Vector3().fromBufferAttribute(vertices, triangles.getX(i))
      .add(new d.Vector3().fromBufferAttribute(vertices, triangles.getX(i + 1)))
      .add(new d.Vector3().fromBufferAttribute(vertices, triangles.getX(i + 2))).multiplyScalar(1 / 3)
    const projection = d.getNearestRouteProjection(center.x, center.z, points, index)
    if (projection.nearestDistanceMeters < from || projection.nearestDistanceMeters > to) continue
    ray.set(center.clone().add(new d.Vector3(0, 2, 0)), down)
    const hit = ray.intersectObject(mesh)[0]
    assert.ok(hit, '舗装面がありません')
    const lift = Math.abs(center.y - hit.point.y - 0.0385)
    error = Math.max(error, lift); checks++
    assert.ok(lift < 0.012, '山形表示が路面勾配に沿っていません')
  }
  road.dispose()
}
geometry.dispose(); material.dispose()
console.log(`山形路面表示検証成功: ${count}個 / ${checks}面 / 道路端余裕${clearance.toFixed(2)}m / 高さ差${error.toFixed(4)}m`)
