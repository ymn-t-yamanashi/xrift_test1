import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { referenceClippedTerrainHeight } from './terrain-grid-reference.mjs'

const bundle = await build({
  stdin: {
    contents: `
      export * from './forestContactShadows'
      export { getTerrainPlacementGrid } from './terrainPlacement'
      export { visitTerrainShoulderTriangles, getTerrainShoulderSurfaceHeight } from './terrainShoulderSurface'
      export { getRoadSurfaceWidthAtDistance, WORLD_CONFIG } from './constants'
      export { getTerrainCellTriangles } from './terrainPlacement'
      export { getTerrainHeight } from './terrainHeight'
      export { createRouteSegmentIndex } from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS, getRouteNormal } from './roadGeometry'
      export { Sphere, Vector3 } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const camera = new d.Vector3(), moved = new d.Vector3()
const step = d.FOREST_CONTACT_CULL_STEP_METERS, distance = d.FOREST_CONTACT_DISTANCE_METERS
for (let i = 0; i < 2000; i++) {
  const angle = i * 2.399963229728653, radius = 1 + i % 29
  const bounds = new d.Sphere(new d.Vector3(Math.cos(angle) * (distance + i % 42 - 10), 0,
    Math.sin(angle) * (distance + i % 42 - 10)), radius)
  moved.set(Math.cos(angle) * (step - 0.001), 0, Math.sin(angle) * (step - 0.001))
  if (moved.distanceTo(bounds.center) <= distance + radius)
    assert.ok(d.isForestContactCellVisible(camera, bounds), '移動中の接地影が欠落します')
}
assert.equal(d.isForestContactCellVisible(camera, new d.Sphere(new d.Vector3(1000, 0, 0), 1)), false)
const stereoBounds = new d.Sphere(new d.Vector3(distance + step + 2, 0, 0), 1)
assert.equal(d.isForestContactCellVisibleFromEyes([camera, new d.Vector3(2, 0, 0)], stereoBounds), true)
assert.equal(d.isForestContactCellVisibleFromEyes([camera], stereoBounds), false)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points), grid = d.getTerrainPlacementGrid(points)
const trees = []
for (let i = 500; i < points.length - 500; i += 2300) {
  const p = points[i], normal = d.getRouteNormal(points, i)
  for (const side of [-1, 1]) {
    const offset = side * (9 + i % 21)
    trees.push({ position: [p.x + normal.x * offset, p.y, p.z + normal.z * offset], scale: 2.5 })
  }
}
for (let i = 1000; i < points.length - 1000; i += 3700) {
  const p = points[i], normal = d.getRouteNormal(points, i)
  const offset = d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2 + 2.8
  trees.push({ position: [p.x + normal.x * offset, p.y, p.z + normal.z * offset], scale: 2.5 })
}
const geometry = d.createForestContactGeometry(trees, points, index)
const positions = geometry.getAttribute('position'), uv = geometry.getAttribute('uv')
assert.ok(positions.count > trees.length * 3 && geometry.getIndex().count > 0)
for (let i = 0; i < positions.count; i += 1) {
  assert.ok(uv.getX(i) >= -1e-5 && uv.getX(i) <= 1.00001 && uv.getY(i) >= -1e-5 && uv.getY(i) <= 1.00001)
}
const triangles = geometry.getIndex()
let checked = 0, shoulderChecks = 0
for (let i = 0; i < triangles.count; i += 3) {
  const ids = [triangles.getX(i), triangles.getX(i + 1), triangles.getX(i + 2)]
  const average = (get) => ids.reduce((sum, id) => sum + get(id), 0) / 3
  const x = average(id => positions.getX(id)), z = average(id => positions.getZ(id))
  const y = average(id => positions.getY(id)) - d.FOREST_CONTACT_LIFT_METERS
  const ground = referenceClippedTerrainHeight(d, grid, points, index, x, z)
  const shoulders = []
  const cross = (a, b, px, pz) => (b.x - a.x) * (pz - a.z) - (b.z - a.z) * (px - a.x)
  d.visitTerrainShoulderTriangles(x - 0.001, x + 0.001, z - 0.001, z + 0.001, points, index, ([a, b, c]) => {
    const area = cross(a, b, c.x, c.z)
    if (Math.abs(area) < 1e-12) return
    const weights = [cross(b, c, x, z) / area, cross(c, a, x, z) / area, cross(a, b, x, z) / area]
    if (Math.min(...weights) >= -0.001) shoulders.push(weights[0] * a.y + weights[1] * b.y + weights[2] * c.y)
  })
  const errors = [ground, ...shoulders].filter(h => h !== null).map(h => Math.abs(h - y))
  assert.ok(errors.length && Math.min(...errors) < 0.004, `接地影が描画面から離れています: ${JSON.stringify({ x, z, y, ground, shoulders })}`)
  if (shoulders.some(h => Math.abs(h - y) < 0.004)) shoulderChecks++
  checked++
}
assert.ok(checked > 100 && shoulderChecks > 10, '路肩と地形の照合が不足しています')
const texture = d.createForestContactTexture(), pixels = texture.image.data
const size = texture.image.width
assert.equal(pixels[3], 0)
assert.ok(pixels[((size / 2) * size + size / 2) * 4 + 3] > 250)
for (let i = 0; i < size; i += 1) {
  assert.equal(pixels[i * 4 + 3], 0)
  assert.equal(pixels[(i * size) * 4 + 3], 0)
}
console.log(`樹木接地影検証成功: ${trees.length}本 / ${checked}三角形・路肩${shoulderChecks}点 / 周縁透明`)
geometry.dispose(); texture.dispose()
