import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './mappedBuildings'
      export { OSM_BUILDING_FOOTPRINTS } from './osmBuildingData'
      export { ROAD_CENTERLINE_POINTS } from './route'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { getTerrainHeight } from './terrainHeight'
      export { getTerrainPlacementHeight } from './terrainPlacement'
      export { DIGITAL_TOWER_POSITION, DIGITAL_TOWER_SITE_RADIUS } from './digitalTower'
      export { getSummitParkingLayout, isInsideSummitParkingFootprint } from './summitFacilities'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const sites = d.getMappedBuildingSites(), points = d.ROAD_CENTERLINE_POINTS
const index = d.createRouteSegmentIndex(points), parking = d.getSummitParkingLayout(d.ROAD_RENDER_POINTS)
assert.ok(sites.length >= 20 && sites.length <= d.OSM_BUILDING_FOOTPRINTS.length)
assert.equal(new Set(sites.map((s) => s.id)).size, sites.length)
for (const site of sites) {
  assert.ok(site.area >= 20 && site.floors >= 1 && site.floors <= 3)
  for (const [x, z] of site.outline) {
    assert.ok(Number.isFinite(x) && Number.isFinite(z))
    assert.ok(d.isNearMappedBuilding(x, z, 0.001), '外形の空間索引に欠落があります')
    const p = d.getNearestRouteProjection(x, z, points, index)
    assert.ok(p.nearestDistance >= d.getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2 + 1.9)
    assert.ok(!d.isInsideSummitParkingFootprint(x, z, parking, 0.9))
  }
  assert.ok(!d.isNearMappedBuilding(d.DIGITAL_TOWER_POSITION.x, d.DIGITAL_TOWER_POSITION.z, d.DIGITAL_TOWER_SITE_RADIUS))
}
assert.equal(d.isNearMappedBuilding(-100000, -100000, 5), false)
const { body, glass } = d.createMappedBuildingGeometry(points, index)
for (const geometry of [body, glass]) {
  for (const name of ['position', 'normal', 'color']) {
    const a = geometry.getAttribute(name)
    assert.ok(a.count > 0 && [...a.array].every(Number.isFinite), `${name} が不正です`)
  }
  assert.ok(geometry.getIndex().count >= 3)
}
// 壁の下端が地表に埋まり、屋上が地表より上にあることを確かめる。
const pos = body.getAttribute('position')
let buried = 0, above = 0
for (let i = 0; i < pos.count; i += 37) {
  const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
  const g = d.getTerrainHeight(x, z, points, index)
  const ground = d.getTerrainPlacementHeight(x, z, points, index, g)
  if (y < ground - 0.1) buried += 1
  if (y > ground + 2) above += 1
}
assert.ok(buried > 10 && above > 10, '建物の接地を確認できません')
console.log(`建物検証成功: ${sites.length}/${d.OSM_BUILDING_FOOTPRINTS.length}件 / 壁屋上${body.getIndex().count / 3}三角形 / 接地・道路・施設余裕`)
body.dispose(); glass.dispose()
