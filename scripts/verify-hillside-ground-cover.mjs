import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './hillsideGroundCover'; export * from './terrainHillside';
      export * from './terrainHeight'; export * from './terrainPlacement'; export * from './roadGeometry';
      export * from './routeSpatialIndex'; export * from './vegetationMap'; export * from './constants';
      export { isNearMappedRoadArea } from './mappedRoadArea'; export { createForestGrassGeometry } from './forestUnderstory';
      export { Vector3, Quaternion } from 'three'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const ground = (x, z, scale) => {
  const sample = d.getTerrainHeight(x, z, points, index)
  if (sample.distanceToRoad <= d.getRoadSurfaceWidthAtDistance(sample.distanceMeters) / 2 + scale * 0.75 + 0.2
    || d.isNearMappedRoadArea(x, z, scale * 0.3)) return null
  return d.getTerrainPlacementHeight(x, z, points, index, sample)
}
const clear = (x, z) => !d.isNearNonForestVegetation(x, z, 0.5)
const patches = d.createHillsideGrassPatches(points, index, ground, clear)
assert.ok(patches.length > 500)
assert.equal(d.createHillsideGrassPatches(points, index, () => null, clear).length, 0)
assert.equal(d.createHillsideGrassPatches(points, index, ground, () => false).length, 0)
const again = d.createHillsideGrassPatches(points, index, ground, clear)
assert.deepEqual(patches, again)
const counts = d.ESTIMATED_HILLSIDES.map(() => 0)
const grass = d.createForestGrassGeometry(), vertices = grass.getAttribute('position')
let maximumRootGap = -Infinity
for (const patch of patches) {
  const i = d.ESTIMATED_HILLSIDES.findIndex(s => patch.station > s.fromMeters && patch.station < s.toMeters && patch.side === s.side)
  assert.ok(i >= 0)
  counts[i]++
  assert.ok(patch.edge >= 2.8 && clear(patch.x, patch.z))
  assert.ok(Math.abs(patch.y - (ground(patch.x, patch.z, patch.scale) - 0.06)) < 1e-8)
  const slope = Math.hypot(patch.slopeX, patch.slopeZ)
  assert.ok(slope >= 0.12 && slope <= 1.8)
  const matrix = d.getHillsideGrassMatrix(patch)
  assert.ok(matrix.elements.every(Number.isFinite))
  const up = new d.Vector3(0, 1, 0).transformDirection(matrix)
  const normal = new d.Vector3(-patch.slopeX, 1, -patch.slopeZ).normalize()
  assert.ok(up.dot(normal) > new d.Vector3(0, 1, 0).dot(normal))
  if (counts.reduce((sum, n) => sum + n, 0) % 20 === 0) {
    for (let i = 0; i < vertices.count; i++) {
      if (vertices.getY(i) > -0.179) continue
      const root = new d.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(matrix)
      const surface = ground(root.x, root.z, patch.scale)
      if (surface !== null) maximumRootGap = Math.max(maximumRootGap, root.y - surface)
    }
  }
}
assert.ok(counts.every(n => n > 20), `斜面の草株が不足しています ${counts}`)
assert.ok(maximumRootGap < 0.05, `斜面の草の根が浮いています ${maximumRootGap.toFixed(3)}m`)
grass.dispose()
console.log(`斜面草株検証成功: ${patches.length}群 / 区間別 ${counts.join('・')} / 根元の最大浮き ${maximumRootGap.toFixed(3)}m / 除外・再現性`)
