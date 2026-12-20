import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './mappedBuildings'
      export { OSM_BUILDING_FOOTPRINTS } from './osmBuildingData'
      export { PLATEAU_BUILDINGS } from './plateauBuildingData'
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
const sites = d.getMappedBuildingSites(), points = d.ROAD_RENDER_POINTS
const index = d.createRouteSegmentIndex(points), parking = d.getSummitParkingLayout(d.ROAD_RENDER_POINTS)
assert.ok(sites.length >= 60 && sites.length <= d.OSM_BUILDING_FOOTPRINTS.length + d.PLATEAU_BUILDINGS.length)
assert.equal(new Set(sites.map((s) => s.id)).size, sites.length)
const plateau = new Map(d.PLATEAU_BUILDINGS.map(b => [b.id, b]))
assert.equal(plateau.size, d.PLATEAU_BUILDINGS.length)
assert.ok(sites.filter(s => s.source === 'plateau').length >= 40, 'PLATEAUの建物が不足しています')
assert.ok(sites.some(s => s.source === 'osm'), 'OSMの補完建物がありません')
for (const site of sites) {
  assert.ok(site.area >= 20 && site.floors >= 1 && site.floors <= 40)
  assert.ok(Number.isFinite(site.heightMeters) && site.heightMeters >= 1.5 && site.heightMeters <= 150)
  if (site.source === 'plateau') {
    assert.equal(site.heightMeters, plateau.get(site.id).heightMeters)
    assert.deepEqual(site.outline, plateau.get(site.id).outline)
  }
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
const groundAt = (x, z) => {
  const ground = d.getTerrainHeight(x, z, points, index)
  return d.getTerrainPlacementHeight(x, z, points, index, ground)
}
let foundationChecks = 0
for (const site of sites) for (let i = 0; i < site.outline.length; i++) {
  const [ax, az] = site.outline[i], [bx, bz] = site.outline[(i + 1) % site.outline.length]
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4))
  const at = t => [ax + (bx - ax) * t, az + (bz - az) * t]
  for (let j = 0; j < steps; j++) {
    const a = groundAt(...at(j / steps)) - d.BUILDING_FOUNDATION_DEPTH_METERS
    const b = groundAt(...at((j + 1) / steps)) - d.BUILDING_FOUNDATION_DEPTH_METERS
    for (let k = 1; k < 8; k++) {
      const t = k / 8, ground = groundAt(...at((j + t) / steps))
      assert.ok(a * (1 - t) + b * t < ground - 0.05, '基礎と地形の間に隙間があります')
      foundationChecks++
    }
  }
}
assert.ok(foundationChecks > 1000)
for (const geometry of [body, glass]) {
  for (const name of ['position', 'normal', 'color']) {
    const a = geometry.getAttribute(name)
    assert.ok(a.count > 0 && [...a.array].every(Number.isFinite), `${name} が不正です`)
  }
  assert.ok(geometry.getIndex().count >= 3)
}
// 壁の下端が地表に埋まり、屋上が地表より上にあることを確かめる。
const pos = body.getAttribute('position')
const cornerHeights = new Map()
for (let i = 0; i < pos.count; i++) {
  const key = `${pos.getX(i).toFixed(2)}:${pos.getZ(i).toFixed(2)}`
  const values = cornerHeights.get(key)
  if (values) values.push(pos.getY(i))
  else cornerHeights.set(key, [pos.getY(i)])
}
for (const site of sites.filter(s => s.source === 'plateau')) {
  let highest = -Infinity
  for (let i = 0; i < site.outline.length; i++) {
    const [ax, az] = site.outline[i], [bx, bz] = site.outline[(i + 1) % site.outline.length]
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4))
    for (let j = 0; j <= steps; j++) {
      const x = ax + (bx - ax) * j / steps, z = az + (bz - az) * j / steps
      const g = d.getTerrainHeight(x, z, points, index)
      highest = Math.max(highest, d.getTerrainPlacementHeight(x, z, points, index, g))
    }
  }
  const [x, z] = site.outline[0], heights = cornerHeights.get(`${x.toFixed(2)}:${z.toFixed(2)}`) ?? []
  assert.ok(heights.some(y => Math.abs(y - (highest + 0.15 + site.heightMeters + 0.2)) < 0.01),
    `公開LOD1の高さが屋上に反映されていません ${site.id}`)
}
let buried = 0, above = 0
for (let i = 0; i < pos.count; i += 37) {
  const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
  const g = d.getTerrainHeight(x, z, points, index)
  const ground = d.getTerrainPlacementHeight(x, z, points, index, g)
  if (y < ground - 0.1) buried += 1
  if (y > ground + 2) above += 1
}
assert.ok(buried > 10 && above > 10, '建物の接地を確認できません')
console.log(`建物検証成功: PLATEAU ${sites.filter(s => s.source === 'plateau').length}件・OSM補完 ${sites.filter(s => s.source === 'osm').length}件 / 壁屋上${body.getIndex().count / 3}三角形 / 接地・道路・施設余裕`)
body.dispose(); glass.dispose()
