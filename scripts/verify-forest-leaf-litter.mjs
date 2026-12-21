import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export * from './forestLeafLitter'
    export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'
    export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
    export { getTerrainHeight } from './terrainHeight'
    export { getTerrainPlacementHeight } from './terrainPlacement'
    export { getRoadSurfaceWidthAtDistance } from './constants'
    export { Vector3 } from 'three'
  ` }, bundle: true, platform: 'node', format: 'esm', write: false,
})
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const near = d.createForestLeafPatchGeometry(), far = d.createForestLeafPatchGeometry(true)
assert.equal(near.getIndex().count / 3, 12 * 30)
assert.equal(far.getIndex().count / 3, 12 * 2)
for (const geometry of [near, far]) {
  for (const name of ['position', 'normal', 'color']) assert.ok(geometry.getAttribute(name).array.every(Number.isFinite))
  geometry.computeBoundingBox()
  assert.ok(geometry.boundingBox.max.x < d.FOREST_LEAF_PATCH_RADIUS && geometry.boundingBox.min.x > -d.FOREST_LEAF_PATCH_RADIUS)
  assert.ok(geometry.boundingBox.max.z < d.FOREST_LEAF_PATCH_RADIUS && geometry.boundingBox.min.z > -d.FOREST_LEAF_PATCH_RADIUS)
}
const trees = [{ x: 0, z: 0 }, { x: 12, z: 7 }]
const plane = (x, z) => x * 0.2 - z * 0.1
const patches = d.createForestLeafPatches(trees, plane)
assert.deepEqual(patches, d.createForestLeafPatches(trees, plane))
assert.ok(patches.length >= 4)
assert.equal(d.createForestLeafPatches(trees, () => null).length, 0)
assert.equal(d.createForestLeafPatches(trees, (x, z) => x * x + z * z).length, 0)
for (const patch of patches) {
  const matrix = d.getForestLeafPatchMatrix(patch)
  const up = new d.Vector3(0, 1, 0).transformDirection(matrix)
  assert.ok(up.distanceTo(new d.Vector3(-0.2, 1, 0.1).normalize()) < 1e-6)
}
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const ground = (x, z, radius) => {
  const g = d.getTerrainHeight(x, z, points, index)
  if (g.distanceToRoad < d.getRoadSurfaceWidthAtDistance(g.distanceMeters) / 2 + radius + 1) return null
  return d.getTerrainPlacementHeight(x, z, points, index, g)
}
const samples = []
for (const station of [2288, 3200, 4500, 6100]) {
  const p = d.getRoadRenderPointAtDistance(station), n = d.getRoadCorridorNormalAtDistance(points, station)
  for (const side of [-1, 1]) for (const offset of [12, 19, 27]) {
    samples.push({ x: p.x + n.x * side * offset, z: p.z + n.z * side * offset })
  }
}
const actual = d.createForestLeafPatches(samples, ground)
assert.ok(actual.length >= 12, '地形に沿う落ち葉が不足しています')
for (const p of actual) {
  assert.ok(Math.abs(p.normal.reduce((sum, n) => sum + n * n, 0) - 1) < 1e-6)
  const height = ground(p.x, p.z, d.FOREST_LEAF_PATCH_RADIUS * p.scale)
  assert.ok(height !== null && Math.abs(p.y - height - 0.012) < 1e-6)
}
near.dispose(); far.dispose()
console.log(`林床落ち葉検証成功: 地形上${actual.length}群 / 近景360・遠景24三角形 / 勾配・除外・再現性`)
