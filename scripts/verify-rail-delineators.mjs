import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: "export { OBSERVED_RAIL_DELINEATORS, hasGuardrailAt, hasVirtualGuardrailAt } from './roadFixtures'; export { ROAD_RENDER_POINTS } from './roadGeometry'; export { getGuardrailCenter } from './guardrailGeometry'; export { getRoadSurfaceWidthAtDistance } from './constants'; export { getTerrainHeight } from './terrainHeight'; export { getTerrainPlacementHeight } from './terrainPlacement'; export { createRouteSegmentIndex } from './routeSpatialIndex'",
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const fixture = data.OBSERVED_RAIL_DELINEATORS
assert.equal(new Set(fixture.reflectorDistancesMeters).size, fixture.reflectorDistancesMeters.length)
assert.ok(fixture.reflectorRadiusMeters > 0 && fixture.reflectorHeightMeters > 0.7)
assert.ok(fixture.boardOffsetFromRoadEdgeMeters > 0.35)
for (const distance of [...fixture.reflectorDistancesMeters, fixture.boardDistanceMeters]) {
  assert.ok(data.hasGuardrailAt(distance, fixture.side), `${distance}mに実柵がありません`)
  assert.equal(data.hasVirtualGuardrailAt(distance, fixture.side), false)
}
const routeIndex = data.createRouteSegmentIndex(data.ROAD_RENDER_POINTS)
for (const distance of fixture.reflectorDistancesMeters) {
  const index = data.ROAD_RENDER_POINTS.findIndex((point) => point.distanceMeters === distance)
  assert.ok(index >= 0)
  const point = data.ROAD_RENDER_POINTS[index]
  const center = data.getGuardrailCenter(data.ROAD_RENDER_POINTS, index, fixture.side)
  const offset = Math.hypot(center.x - point.x, center.z - point.z)
  assert.ok(offset >= data.getRoadSurfaceWidthAtDistance(distance) / 2 + 0.34)
  const ground = data.getTerrainHeight(center.x, center.z, data.ROAD_RENDER_POINTS, routeIndex)
  const surface = data.getTerrainPlacementHeight(center.x, center.z, data.ROAD_RENDER_POINTS, routeIndex, ground)
  assert.ok(center.y - surface >= 0.38 && center.y - surface <= 0.70, '反射板の支持位置が梁の高さから外れています')
}
console.log(`柵の反射板検証成功: ${fixture.reflectorDistancesMeters.length}組・矢印板1枚`)
