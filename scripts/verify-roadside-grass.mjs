import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './roadsideGrass'
      export * from './roadGeometry'
      export * from './routeSpatialIndex'
      export * from './terrainHeight'
      export * from './terrainPlacement'
      export * from './terrainShoulder'
      export * from './vegetationMap'
      export { isNearMappedBuilding } from './mappedBuildings'
      export { getSummitParkingLayout, isInsideSummitParkingFootprint } from './summitFacilities'
      export { isInsideDigitalTowerSite } from './digitalTower'
      export { OBSERVED_THEATRE_MUSEUM_SIGN } from './roadFixtures'
      export * from './constants'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const near = d.createRoadsideGrassGeometry(), far = d.createRoadsideGrassGeometry(true)
for (const geometry of [near, far]) {
  for (const name of ['position', 'normal', 'color']) {
    assert.ok(geometry.getAttribute(name).array.every(Number.isFinite))
  }
  geometry.computeBoundingBox()
  assert.ok(geometry.boundingBox.max.y <= 0.421 && geometry.boundingBox.min.y >= -0.091)
}
assert.equal(near.getAttribute('position').count / 3, 75)
assert.equal(far.getAttribute('position').count / 3, 9)
const vertices = near.getAttribute('position')
let bladeRadius = 0
for (let i = 0; i < vertices.count; i++) bladeRadius = Math.max(bladeRadius, Math.hypot(vertices.getX(i), vertices.getZ(i)))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const parking = d.getSummitParkingLayout(points), sign = d.OBSERVED_THEATRE_MUSEUM_SIGN
const frame = d.getRoadRenderPointAtDistance(sign.distanceMeters)
const signX = frame.x - Math.cos(frame.heading) * sign.lateralOffsetMeters * sign.side
const signZ = frame.z + Math.sin(frame.heading) * sign.lateralOffsetMeters * sign.side
const clear = (x, z, radius) => !d.isNearMappedBuilding(x, z, radius)
  && !d.isInsideSummitParkingFootprint(x, z, parking, radius) && !d.isInsideDigitalTowerSite(x, z, radius)
  && Math.hypot(x - signX, z - signZ) > sign.widthMeters / 2 + radius
const plants = d.createRoadsideGrass(points, index, clear)
assert.ok(plants.length > 45000 && plants.length < 80000, '草株数が範囲外です')
let shoulder = 0, minEdge = Infinity
for (const p of plants) {
  assert.equal(d.isNearNonForestVegetation(p.x, p.z), false, '非森林区画に道路脇の草があります')
  assert.ok(clear(p.x, p.z, 0.45) && d.isRoadsideGrassClearOfFixtures(p.station, p.side, p.edge))
  const kind = d.getVegetationKind(p.x, p.z)
  assert.ok(kind === null || kind === 'F' || kind === 'C')
  const ground = d.getTerrainHeight(p.x, p.z, points, index)
  const half = d.getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2
  minEdge = Math.min(minEdge, ground.distanceToRoad - half)
  assert.ok(ground.distanceToRoad > half + Math.max(0.55, bladeRadius * p.scale), '葉が道路面へ入っています')
  let expected
  if (p.edge <= d.WORLD_CONFIG.terrainRoadCutMargin) {
    const frame = d.getRoadRenderPointAtDistance(p.station, points)
    const outer = half + d.WORLD_CONFIG.terrainRoadCutMargin
    const x = frame.x - Math.cos(frame.heading) * outer * p.side
    const z = frame.z + Math.sin(frame.heading) * outer * p.side
    const outerHeight = d.getTerrainHeight(x, z, points, index).height + 0.01
    expected = d.getShoulderSurfaceHeight({ ...frame, distanceMeters: p.station }, p.side, ground.distanceToRoad, outerHeight)
    shoulder++
  } else expected = d.getTerrainPlacementHeight(p.x, p.z, points, index, ground)
  assert.ok(Math.abs(p.y + 0.015 - expected) < 1e-6, '草の根が路肩に接地していません')
}
assert.ok(shoulder > 10000)
assert.equal(d.createRoadsideGrass(points, index, () => false).length, 0)
near.dispose(); far.dispose()
console.log(`道路脇の草検証成功: ${plants.length}株 / 路肩${shoulder}株 / 道路端余裕${minEdge.toFixed(2)}m / 75→9三角形`)
