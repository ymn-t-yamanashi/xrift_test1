import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './buildingEntrance'; export * from './mappedBuildings'; export * from './buildingRoof';
    export { SHIZUOKA_BUILDING_ROOFS } from './shizuokaBuildingRoofs';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex';
    export { getTerrainHeight } from './terrainHeight'; export { getTerrainPlacementHeight } from './terrainPlacement';
    export { getRoadSurfaceWidthAtDistance } from './constants'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const rectangle = [[0, 0], [8, 0], [8, 6], [0, 6]]
for (const outline of [rectangle, [...rectangle].reverse()]) {
  const flat = d.getBuildingEntrance(outline, 0.5, 3.2, () => 0, () => 5, () => true)
  assert.ok(flat && flat.steps.length >= 3 && flat.steps.length <= 5)
  assert.equal(flat.threshold, 0.5)
  assert.equal(d.getBuildingEntrance(outline, 2, 3.2, () => 0, () => 5, () => true), null)
  assert.equal(d.getBuildingEntrance(outline, 0, 3.2, () => 0, () => 5, () => false), null)
  assert.equal(d.getBuildingStairRailSegments({ ...flat, steps: flat.steps.slice(0, 3) }).length, 0)
}
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const ground = (x, z) => d.getTerrainPlacementHeight(x, z, points, index, d.getTerrainHeight(x, z, points, index))
const road = (x, z) => d.getNearestRouteProjection(x, z, points, index)
let entrances = 0, stairs = 0, steps = 0, railed = 0
const inside = (x, z, corners) => {
  let positive = false, negative = false
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length]
    const cross = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])
    positive ||= cross > 1e-6
    negative ||= cross < -1e-6
  }
  return !(positive && negative)
}
for (const site of d.getMappedBuildingSites()) {
  if (site.area < 50) continue
  let highest = -Infinity
  for (let i = 0; i < site.outline.length; i++) {
    const a = site.outline[i], b = site.outline[(i + 1) % site.outline.length]
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4))
    for (let j = 0; j <= n; j++) highest = Math.max(highest, ground(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n))
  }
  const base = d.getMappedBuildingBaseHeight(site, highest, points, index)
  const observed = site.source === 'plateau' ? d.SHIZUOKA_BUILDING_ROOFS[site.id] : undefined
  const layout = observed ? null : d.getBuildingRoofLayout(site.outline, site.usages, site.heightMeters, site.floors, site.id)
  const eave = observed ? Math.min(...site.outline.map(([x, z]) => d.getObservedBuildingRoofHeight(observed, base + site.heightMeters, x, z)))
    : base + site.heightMeters - (layout?.rise ?? 0)
  const entrance = d.getBuildingEntrance(site.outline, base, (eave - base) / site.floors, ground,
    (x, z) => road(x, z).nearestDistance, (x, z) => {
      const p = road(x, z)
      return p.nearestDistance >= d.getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2 + 0.5
        && !d.isNearMappedBuilding(x, z, 0.15, site.id)
    })
  if (!entrance) continue
  entrances++
  if (entrance.steps.length > 1) stairs++
  assert.ok(entrance.threshold >= base && entrance.threshold <= base + 0.55)
  for (const [i, step] of entrance.steps.entries()) {
    steps++
    assert.ok(Math.abs(step.top - (entrance.threshold - i * 0.17)) < 1e-8)
    for (const [x, z] of step.corners) {
      assert.ok(step.bottom < ground(x, z) && step.top >= ground(x, z) - 0.04)
      assert.ok(!d.isNearMappedBuilding(x, z, 0.15, site.id))
      const p = road(x, z)
      assert.ok(p.nearestDistance >= d.getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2 + 0.5)
    }
  }
  const rails = d.getBuildingStairRailSegments(entrance)
  if (entrance.steps.length >= 4) {
    railed++
    assert.equal(rails.length, entrance.steps.length >= 5 ? 10 : 8)
    for (const rail of rails) {
      assert.ok(rail.radius >= 0.02 && rail.radius <= 0.03)
      assert.ok(Math.hypot(...rail.from.map((v, i) => v - rail.to[i])) > 0.01)
      for (const [x, y, z] of [rail.from, rail.to]) {
        assert.ok(entrance.steps.some(step => inside(x, z, step.corners) && y >= step.top - 0.03
          && y <= step.top + 1.1), '手すりが階段の範囲から外れています')
      }
    }
  } else assert.equal(rails.length, 0)
}
assert.ok(entrances >= 10 && stairs > 0 && railed > 0)
console.log(`建物入口検証成功: ${entrances}入口 / ${stairs}箇所に階段 / ${steps}段 / 手すり${railed}箇所`)
