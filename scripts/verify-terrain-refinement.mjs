import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { referenceTerrainTriangleHeight } from './terrain-grid-reference.mjs'

const bundle = await build({
  stdin: {
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
    contents: `export * from './terrainPlacement'; export * from './terrainHeight';
      export * from './routeSpatialIndex'; export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance, getRouteNormal } from './roadGeometry'`,
  }, bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points), grid = d.getTerrainPlacementGrid(points)
const triangles = (col, row) => d.getTerrainCellTriangles(grid, col, row, points, index)
const edges = (col, row, axis, coordinate) => {
  const values = new Set()
  for (const triangle of triangles(col, row)) for (const p of triangle) {
    if (p[axis] === coordinate) values.add(p[1 - axis])
  }
  return [...values].sort((a, b) => a - b).join(',')
}
let fine = 0, transition = 0, coarse = 0
for (let row = 0; row < grid.cellsZ; row++) for (let col = 0; col < grid.cellsX; col++) {
  const cell = triangles(col, row)
  if (cell.length === 8) fine++
  else if (cell.length > 2) transition++
  else coarse++
  let area = 0
  for (const [a, b, c] of cell) {
    const twice = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    assert.ok(twice < 0, '地形の面の向きが逆です')
    area -= twice / 2
  }
  assert.equal(area, 4, '地形格子に隙間または重複があります')
  if (col + 1 < grid.cellsX) assert.equal(edges(col, row, 0, 2), edges(col + 1, row, 0, 0), '東西の境界が一致しません')
  if (row + 1 < grid.cellsZ) assert.equal(edges(col, row, 1, 2), edges(col, row + 1, 1, 0), '南北の境界が一致しません')
}
assert.ok(fine > 1000 && transition > 100 && coarse > 1000, '地形の細分化範囲が不正です')

const height = (x, z) => d.getTerrainHeight(x, z, points, index).height
const cache = new Map()
let before = 0, after = 0, count = 0
for (let station = 0; station < 6980; station += 19) {
  const p = d.getRoadRenderPointAtDistance(station)
  const i = Math.min(points.length - 1, Math.max(0, Math.round(station / 0.1)))
  const normal = d.getRouteNormal(points, i)
  for (const offset of [-49.3, -32.1, -17.7, 17.7, 32.1, 49.3]) {
    const x = p.x + normal.x * offset, z = p.z + normal.z * offset
    const gx = (x - grid.minX) / grid.stepX, gz = (z - grid.minZ) / grid.stepZ
    const col = Math.floor(gx), row = Math.floor(gz), u = gx - col, v = gz - row
    const x0 = grid.minX + col * grid.stepX, z0 = grid.minZ + row * grid.stepZ
    const old = u + v <= 1
      ? height(x0, z0) * (1 - u - v) + height(x0 + grid.stepX, z0) * u + height(x0, z0 + grid.stepZ) * v
      : height(x0 + grid.stepX, z0 + grid.stepZ) * (u + v - 1) + height(x0 + grid.stepX, z0) * (1 - v) + height(x0, z0 + grid.stepZ) * (1 - u)
    const current = d.getTerrainGridSurfaceHeight(x, z, points, index, d.getTerrainHeight(x, z, points, index))
    const reference = referenceTerrainTriangleHeight(d, grid, points, index, x, z, cache)
    assert.ok(Math.abs(current - reference) < 1e-7, '接地高さと描画三角形が一致しません')
    const continuous = height(x, z)
    before += (old - continuous) ** 2; after += (current - continuous) ** 2; count++
  }
}
assert.ok(after < before * 0.8, '細分化による地表補間の改善が不足しています')
console.log(`地形細分化検証成功: 細分${fine}・接続${transition}・従来${coarse}格子 / ${count}点の補間誤差RMS ${(Math.sqrt(before / count)).toFixed(3)}→${(Math.sqrt(after / count)).toFixed(3)}m`)
