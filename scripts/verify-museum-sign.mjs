import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { OBSERVED_THEATRE_MUSEUM_SIGN } from './roadFixtures'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { ROUTE_POINTS } from './route'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { getTerrainHeight } from './terrainHeight'
      export { getSignPostBottom } from './signGrounding'
      export { getJunctionVergePoint, isNearJunctionArea } from './plateauJunction'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const sign = data.OBSERVED_THEATRE_MUSEUM_SIGN
const points = data.ROAD_RENDER_POINTS
const i = points.findIndex((point, index) => index < points.length - 1
  && point.distanceMeters <= sign.distanceMeters && points[index + 1].distanceMeters >= sign.distanceMeters)
assert.ok(i >= 0)
const a = points[i]
const b = points[i + 1]
const f = (sign.distanceMeters - a.distanceMeters) / (b.distanceMeters - a.distanceMeters)
const dx = b.x - a.x
const dz = b.z - a.z
const length = Math.hypot(dx, dz)
const originalX = a.x + dx * f - dz / length * sign.lateralOffsetMeters * sign.side
const originalZ = a.z + dz * f + dx / length * sign.lateralOffsetMeters * sign.side
const yaw = Math.atan2(dx, dz) + sign.faceYawOffsetRadians
const routeIndex = data.createRouteSegmentIndex(points)
const [x, z] = data.getJunctionVergePoint(originalX, originalZ, sign.widthMeters / 2 + 0.3, points, routeIndex)
assert.equal(data.isNearJunctionArea(x, z, sign.widthMeters / 2 + 0.3), false, '案内板が進入部に重なっています')
assert.ok(Math.hypot(x - originalX, z - originalZ) < 15, '案内板が観察位置から離れすぎています')
const centerGround = data.getTerrainHeight(x, z, points, routeIndex).height
let minimumClearance = Infinity
for (const edge of [-1, 1]) {
  const edgeX = x + Math.cos(yaw) * edge * sign.widthMeters / 2
  const edgeZ = z - Math.sin(yaw) * edge * sign.widthMeters / 2
  const projection = data.getNearestRouteProjection(edgeX, edgeZ, points, routeIndex)
  minimumClearance = Math.min(minimumClearance, projection.nearestDistance - data.getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2)
  const postX = x + Math.cos(yaw) * edge * 1.03
  const postZ = z - Math.sin(yaw) * edge * 1.03
  const postGround = data.getTerrainHeight(postX, postZ, points, routeIndex).height
  const bottom = centerGround + data.getSignPostBottom(centerGround, postGround)
  assert.ok(bottom < postGround, '支柱の下端が地形から浮いています')
}
assert.ok(minimumClearance > 0.2, `案内板が道路に重なっています: ${minimumClearance}m`)

const origin = data.ROUTE_POINTS[0]
const radians = Math.PI / 180
const latitudeScale = radians * 6371008.8
const longitudeScale = latitudeScale * Math.cos(origin.latitude * radians)
const cameraX = (138.4474236 - origin.longitude) * longitudeScale
const cameraZ = -(34.9780592 - origin.latitude) * latitudeScale
const facing = ((cameraX - x) * Math.sin(yaw) + (cameraZ - z) * Math.cos(yaw)) / Math.hypot(cameraX - x, cameraZ - z)
assert.ok(facing > 0.9, '案内板の表面が観察地点を向いていません')
console.log(`てあとろん案内板検証成功: 推定${sign.distanceMeters}m / 道路端余裕${minimumClearance.toFixed(2)}m / 観察地点への正面度${facing.toFixed(2)}`)
