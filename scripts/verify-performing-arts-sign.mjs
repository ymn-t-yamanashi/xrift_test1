import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { OBSERVED_PERFORMING_ARTS_PARK_SIGN, OBSERVED_THEATRE_MUSEUM_SIGN } from './roadFixtures'
      export { getRoadRenderPointAtDistance, ROAD_RENDER_POINTS } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { getTerrainHeight } from './terrainHeight'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const sign = data.OBSERVED_PERFORMING_ARTS_PARK_SIGN
const point = data.getRoadRenderPointAtDistance(sign.distanceMeters)
const sideX = -Math.cos(point.heading) * sign.side
const sideZ = Math.sin(point.heading) * sign.side
const x = point.x + sideX * sign.poleOffsetMeters
const z = point.z + sideZ * sign.poleOffsetMeters
const index = data.createRouteSegmentIndex(data.ROAD_RENDER_POINTS)
const projection = data.getNearestRouteProjection(x, z, data.ROAD_RENDER_POINTS, index)
assert.ok(projection.nearestDistance - data.getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2 > 1)
assert.ok(sign.boardCenterHeightMeters - sign.boardHeightMeters / 2 >= 4.5, '標識の道路上空余裕が不足しています')
assert.ok(sign.poleOffsetMeters > sign.boardOffsetMeters + sign.boardWidthMeters / 2)
assert.ok(Math.abs(sign.distanceMeters - data.OBSERVED_THEATRE_MUSEUM_SIGN.distanceMeters) > 10)
assert.ok(Number.isFinite(data.getTerrainHeight(x, z, data.ROAD_RENDER_POINTS, index).height))
console.log(`舞台芸術公園案内検証成功: 推定${sign.distanceMeters}m / 下端${(sign.boardCenterHeightMeters - sign.boardHeightMeters / 2).toFixed(2)}m`)
