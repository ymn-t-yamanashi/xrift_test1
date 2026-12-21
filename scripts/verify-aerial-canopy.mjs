import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './aerialCanopy'; export * from './aerialCanopyData';
    export { ROAD_RENDER_POINTS, getRouteNormal } from './roadGeometry';
    export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex';
    export { shouldKeepForestTree, getSummitParkingLayout } from './summitFacilities';
    export { getRoadSurfaceWidthAtDistance } from './constants';
    export { getVegetationKind, isNearNonForestVegetation } from './vegetationMap';
    export { isNearMappedBuilding } from './mappedBuildings'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points), parking = d.getSummitParkingLayout(points)
const canPlace = (x, z, scale) => d.shouldKeepForestTree(x, z, scale, points, index, parking, true)
  && !d.isNearMappedBuilding(x, z, scale * 1.2)
const trees = d.createAerialCanopyTrees(canPlace)
assert.ok(trees.length > 2000, '画像に基づく沿道樹木が不足しています: ' + trees.length)
assert.deepEqual(trees, d.createAerialCanopyTrees(canPlace), '配置が再現できません')
const grid = new Map(), cell = 4.5, sides = new Set(), sections = new Set()
let minimum = Infinity
for (const tree of trees) {
  assert.ok(d.isAerialCanopyCovered(tree.station))
  assert.equal(d.isNearNonForestVegetation(tree.x, tree.z, tree.scale * 0.6), false)
  assert.ok(canPlace(tree.x, tree.z, tree.scale))
  const p = d.getNearestRouteProjection(tree.x, tree.z, points, index)
  assert.ok(p.nearestDistance >= d.getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2 + 0.85 - 1e-8,
    '幹が舗装端に入っています')
  sides.add(Math.sign(p.signedLateralDistance)); sections.add(Math.floor(tree.station / 500))
  const x = Math.floor(tree.x / cell), z = Math.floor(tree.z / cell)
  for (let a = x - 1; a <= x + 1; a++) for (let b = z - 1; b <= z + 1; b++) {
    for (const other of grid.get(a + ':' + b) ?? []) {
      minimum = Math.min(minimum, Math.hypot(tree.x - other.x, tree.z - other.z))
    }
  }
  const key = x + ':' + z
  if (!grid.has(key)) grid.set(key, [])
  grid.get(key).push(tree)
}
assert.equal(sides.size, 2)
assert.ok(minimum >= 4.79, '樹冠候補の間隔が不足しています: ' + minimum)
assert.ok(sections.size >= 13, '沿道全体を照合できていません')
assert.ok(trees.some(t => t.species === 'conifer') && trees.some(t => t.species === 'broadleaf'))
assert.equal(d.isAerialCanopyCovered(-1), false)
console.log('航空画像の沿道樹木検証成功: ' + d.AERIAL_CANOPY_CANDIDATES.length + '候補 / 配置' + trees.length
  + '本 / ' + sections.size + '区間 / 最小間隔' + minimum.toFixed(2) + 'm')
