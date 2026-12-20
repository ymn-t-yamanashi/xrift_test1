import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundle = await build({
  stdin: { resolveDir: path.join(root, 'nihondaira-world/src'), contents: `
    export { createRoadsideParkingGeometry, getRoadsideParkingHeight, isNearRoadsideParking } from './roadsideParking'
    export { ROADSIDE_PARKING_OUTLINE } from './roadsideParkingData'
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
assert.equal(module.getRoadWidthAtDistance(4000), module.ROAD_CENSUS_SECTIONS[0].carriagewayWidthMeters)
assert.equal(module.getRoadWidthAtDistance(6000), module.ROAD_CENSUS_SECTIONS[1].carriagewayWidthMeters)
for (const sign of [...module.OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS, module.OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP]) {
  assert.equal(sign.speedLimitKph, module.ROAD_CENSUS_SECTIONS[0].speedLimitKph)
}
geometry.dispose()
console.log(`沿道駐車場を検証しました。頂点 ${positions.count}、道路面との最小余裕 ${minimumClearance.toFixed(2)}m、高さ差 ${maxHeightError.toFixed(4)}m。`)
