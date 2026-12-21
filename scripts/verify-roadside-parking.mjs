import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../nihondaira-world/node_modules/three/build/three.module.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundle = await build({
  stdin: { resolveDir: path.join(root, 'nihondaira-world/src'), contents: `
    export { createRoadsideParkingGeometry, createRoadsideParkingAccessGeometry, getRoadsideParkingHeight, isNearRoadsideParking } from './roadsideParking'
    export { ROADSIDE_PARKING_ENTRANCE, hasGuardrailCollisionAt } from './roadFixtures'
    export { getRoadCrossfallHeight } from './roadCrossfall'
    export { ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
    export { ROADSIDE_PARKING_OUTLINE } from './roadsideParkingData'
    export { createRoadsideParkingMarkings, ROADSIDE_STALL_DIVIDERS, PARKING_PAINT_CLEARANCE } from './roadsideParkingMarkings'
    export { ROAD_RENDER_POINTS } from './roadGeometry'
    export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
    export { getRoadSurfaceWidthAtDistance } from './constants'
    export { getRoadWidthAtDistance } from './constants'
    export { ROAD_CENSUS_SECTIONS } from './roadCensusData'
    export { OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS, OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP } from './roadFixtures'
  ` },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const module = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const { ROAD_RENDER_POINTS: route, ROADSIDE_PARKING_OUTLINE: outline } = module
const index = module.createRouteSegmentIndex(route)
const geometry = module.createRoadsideParkingGeometry(route, index)
const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal')
let minimumClearance = Infinity, maxHeightError = 0
for (let i = 0; i < positions.count; i += 1) {
  const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
  assert.ok(Number.isFinite(y) && normals.getY(i) > 0, '舗装の高さと法線が不正です')
  assert.ok(module.isNearRoadsideParking(x, z, 0.02), '外形の外に頂点があります')
  const road = module.getNearestRouteProjection(x, z, route, index)
  minimumClearance = Math.min(minimumClearance, road.nearestDistance - module.getRoadSurfaceWidthAtDistance(road.nearestDistanceMeters) / 2)
  maxHeightError = Math.max(maxHeightError, Math.abs(y - module.getRoadsideParkingHeight(x, z, route, index) - 0.08))
}
assert.ok(minimumClearance > 0.5, '既存の道路面と舗装が重なっています')
assert.ok(maxHeightError < 0.02, '舗装が地形から離れています')
assert.equal(module.isNearRoadsideParking(2300, 500), false)
assert.ok(module.isNearRoadsideParking(outline[0][0], outline[0][1], 0.1))
assert.equal(module.isNearRoadsideParking(outline[0][0] + 20, outline[0][1], 1), false)
const markings = module.createRoadsideParkingMarkings(geometry)
const paint = markings.getAttribute('position'), paintNormals = markings.getAttribute('normal')
assert.equal(module.ROADSIDE_STALL_DIVIDERS.length, 12)
assert.equal(paint.count, 12 * 15 * 2 + 91 * 2)
const mesh = new Mesh(geometry, new MeshBasicMaterial())
mesh.updateMatrixWorld()
const ray = new Raycaster(), direction = new Vector3(0, -1, 0), origin = new Vector3()
let paintError = 0
for (let i = 0; i < paint.count; i += 9) {
  assert.ok(paintNormals.getY(i) > 0, '区画線の面が下を向いています')
  origin.set(paint.getX(i), paint.getY(i) + 5, paint.getZ(i))
  ray.set(origin, direction)
  const hit = ray.intersectObject(mesh)[0]
  assert.ok(hit, '区画線が舗装から外れています')
  paintError = Math.max(paintError, Math.abs(paint.getY(i) - hit.point.y - module.PARKING_PAINT_CLEARANCE))
}
assert.ok(paintError < 0.001, '区画線が舗装面に沿っていません')
markings.dispose(); mesh.material.dispose()
const access = module.createRoadsideParkingAccessGeometry(route, index)
const ap = access.getAttribute('position'), an = access.getAttribute('normal')
const entrance = module.ROADSIDE_PARKING_ENTRANCE
for (let i = 0; i < ap.count; i++) {
  assert.ok(an.getY(i) > 0 && Number.isFinite(ap.getY(i)), '入口舗装の面が不正です')
  const row = Math.floor(i / 17), column = i % 17
  const station = entrance.from + (entrance.to - entrance.from) * row / 26
  assert.equal(module.hasGuardrailCollisionAt(station, entrance.side), false, '入口が柵で塞がれています')
  assert.ok(module.isNearRoadsideParking(ap.getX(i), ap.getZ(i), 0.1), '入口に植生が入ります')
  if (column === 0) {
    const q = module.getNearestRouteProjection(ap.getX(i), ap.getZ(i), route, index)
    const half = module.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2
    const roadY = q.nearestHeight + module.ROAD_SURFACE_Y_OFFSET_METERS
      + module.getRoadCrossfallHeight(half * entrance.side, q.nearestDistanceMeters)
    assert.ok(Math.abs(ap.getY(i) - roadY) < 0.025, '入口と本線に段差があります')
  }
}
access.dispose()
assert.equal(module.getRoadWidthAtDistance(4000), module.ROAD_CENSUS_SECTIONS[0].carriagewayWidthMeters)
assert.equal(module.getRoadWidthAtDistance(6000), module.ROAD_CENSUS_SECTIONS[1].carriagewayWidthMeters)
for (const sign of [...module.OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS, module.OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP]) {
  assert.equal(sign.speedLimitKph, module.ROAD_CENSUS_SECTIONS[0].speedLimitKph)
}
geometry.dispose()
console.log(`沿道駐車場を検証しました。頂点 ${positions.count}、道路面との最小余裕 ${minimumClearance.toFixed(2)}m、高さ差 ${maxHeightError.toFixed(4)}m。公開画像の11区画、塗装高さ差 ${paintError.toFixed(5)}m。`)
