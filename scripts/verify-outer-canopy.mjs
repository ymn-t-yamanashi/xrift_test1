import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './aerialCanopy'; export * from './outerCanopyData';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export * from './routeSpatialIndex';
    export { shouldKeepForestTree, getSummitParkingLayout } from './summitFacilities';
    export { isNearMappedBuilding } from './mappedBuildings';
    export { getVegetationKind, isNearNonForestVegetation } from './vegetationMap';
    export { getForestLandUseCoverage } from './landUseTint';
    export { createWoodlandTrees } from './woodland'; export { createForestInfill } from './forestInfill'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points), parking = d.getSummitParkingLayout(points)
const canPlace = (x, z, scale) => d.shouldKeepForestTree(x, z, scale, points, index, parking)
  && !d.isNearMappedBuilding(x, z, scale * 1.2)
const near = d.createAerialCanopyTrees(canPlace), outer = d.createOuterCanopyTrees(canPlace)
assert.ok(outer.length > 3000 && outer.length <= d.OUTER_CANOPY_CANDIDATES.length)
assert.deepEqual(outer, d.createOuterCanopyTrees(canPlace))
assert.equal(d.isOuterCanopyCovered(950, -40), false)
assert.equal(d.isOuterCanopyCovered(950, 40), true)
assert.equal(d.isOuterCanopyCovered(500, 20), false)
assert.equal(d.isOuterCanopyCovered(500, 60), false)
const occupied = new Map(), cell = 4.7, sides = new Set(), sections = new Set()
const insert = tree => {
  const cx = Math.floor(tree.x / cell), cz = Math.floor(tree.z / cell)
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
    for (const other of occupied.get(`${i}:${j}`) ?? []) {
      assert.ok(Math.hypot(tree.x - other.x, tree.z - other.z) >= cell, '樹木の離隔が不足しています')
    }
  }
  const key = `${cx}:${cz}`, entries = occupied.get(key) ?? []
  entries.push(tree); occupied.set(key, entries)
}
for (const tree of near) insert(tree)
for (const tree of outer) {
  assert.ok(Math.abs(tree.offset) >= 27 && Math.abs(tree.offset) <= 57)
  assert.ok(d.isOuterCanopyCovered(tree.station, tree.offset))
  assert.equal(d.isNearNonForestVegetation(tree.x, tree.z, tree.scale * 0.6), false)
  if (d.getVegetationKind(tree.x, tree.z) === null) assert.ok(d.getForestLandUseCoverage(tree.x, tree.z) >= 0.72)
  assert.ok(canPlace(tree.x, tree.z, tree.scale))
  sides.add(Math.sign(tree.offset)); sections.add(Math.floor(tree.station / 500))
  insert(tree)
}
assert.equal(sides.size, 2)
assert.ok(sections.size >= 13)
const existing = [...near, ...outer]
const woodland = d.createWoodlandTrees(points, index, existing, canPlace)
const infill = d.createForestInfill(points, index, [...existing, ...woodland],
  (x, y, z, scale) => canPlace(x, z, scale))
for (const tree of [...woodland, ...infill]) {
  const p = d.getNearestRouteProjection(tree.x, tree.z, points, index)
  assert.equal(d.isOuterCanopyCovered(p.nearestDistanceMeters, p.signedLateralDistance), false)
}
console.log(`外側樹冠検証成功: 画像候補${d.OUTER_CANOPY_CANDIDATES.length} / 配置${outer.length} / 残る林内推定${woodland.length + infill.length}本`)
