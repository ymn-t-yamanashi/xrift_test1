import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { referenceTerrainTriangleHeight } from './terrain-grid-reference.mjs'

const bundle = await build({
  stdin: {
    contents: `
      export * from './forestContactShadows'
      export { getTerrainPlacementGrid } from './terrainPlacement'
      export { getTerrainCellTriangles } from './terrainPlacement'
      export { getTerrainHeight } from './terrainHeight'
      export { createRouteSegmentIndex } from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS, getRouteNormal } from './roadGeometry'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points), grid = d.getTerrainPlacementGrid(points)
const trees = []
for (let i = 500; i < points.length - 500; i += 2300) {
  const p = points[i], normal = d.getRouteNormal(points, i)
  for (const side of [-1, 1]) {
    const offset = side * (9 + i % 21)
    trees.push({ position: [p.x + normal.x * offset, p.y, p.z + normal.z * offset], scale: 2.5 })
  }
}
const geometry = d.createForestContactGeometry(trees, points, index)
const positions = geometry.getAttribute('position'), uv = geometry.getAttribute('uv')
assert.ok(positions.count > trees.length * 3 && geometry.getIndex().count > 0)
const samples = new Map()
for (let i = 0; i < positions.count; i += 1) {
  const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
  const expected = referenceTerrainTriangleHeight(d, grid, points, index, x, z, samples)
  assert.ok(Math.abs(y - expected - d.FOREST_CONTACT_LIFT_METERS) < 0.002, '接地影が地形面から離れています')
  assert.ok(uv.getX(i) >= -1e-5 && uv.getX(i) <= 1.00001 && uv.getY(i) >= -1e-5 && uv.getY(i) <= 1.00001)
}
const texture = d.createForestContactTexture(), pixels = texture.image.data
const size = texture.image.width
assert.equal(pixels[3], 0)
assert.ok(pixels[((size / 2) * size + size / 2) * 4 + 3] > 250)
for (let i = 0; i < size; i += 1) {
  assert.equal(pixels[i * 4 + 3], 0)
  assert.equal(pixels[(i * size) * 4 + 3], 0)
}
console.log(`樹木接地影検証成功: ${trees.length}本 / ${positions.count}頂点 / 地形三角形追従・周縁透明`)
geometry.dispose(); texture.dispose()
