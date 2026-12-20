import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './shizuokaTerrain'
      export * from './shizuokaTerrainData'
      export * from './terrainHeight'
      export * from './terrainPlacement'
      export { WORLD_CONFIG } from './constants'
      export * from './routeSpatialIndex'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const grid = d.SHIZUOKA_TERRAIN_GRID
assert.equal(d.SHIZUOKA_TERRAIN_HEIGHTS.length, grid.width * grid.height)
assert.ok(d.SHIZUOKA_TERRAIN_HEIGHTS.every((height) => height > 0 && height < 4000), '標高格子に欠損または範囲外の値があります')
assert.equal(d.getShizuokaGroundHeight(grid.minX - 1, grid.minZ), null)
const csv = (await readFile(new URL('../docs/data/shizuoka-ground-profile.csv', import.meta.url), 'utf8'))
  .trim().split('\n').slice(1).map((row) => row.split(',').map(Number))
const errors = csv.map(([distance, ground]) => {
  const p = d.getRoadRenderPointAtDistance(distance)
  const height = d.getShizuokaGroundHeight(p.x, p.z)
  assert.notEqual(height, null)
  return Math.abs(height - ground)
}).sort((a, b) => a - b)
const mean = errors.reduce((sum, e) => sum + e, 0) / errors.length
const p95 = errors[Math.floor(errors.length * 0.95)]
assert.ok(mean < 0.5 && p95 < 1.5 && errors.at(-1) < 5, '元タイルの縦断照合値との差が増えています')

const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const margin = d.WORLD_CONFIG.terrainMargin, cellSize = d.WORLD_CONFIG.terrainCellSize
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
for (const p of points) {
  minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
  minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
}
minX -= margin; maxX += margin; minZ -= margin; maxZ += margin
assert.ok(minX >= grid.minX && maxX < grid.minX + (grid.width - 1) * grid.step
  && minZ >= grid.minZ && maxZ < grid.minZ + (grid.height - 1) * grid.step, '地形全域が公開標高格子に収まっていません')
const stepX = (maxX - minX) / Math.ceil((maxX - minX) / cellSize)
const stepZ = (maxZ - minZ) / Math.ceil((maxZ - minZ) / cellSize)
let placed = 0, largestPlacementCorrection = 0
const vertex = (x, z) => d.getTerrainHeight(x, z, points, index).height
const verifyPlacement = (x, z, ground) => {
  const half = d.getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2
  const placement = d.getTerrainPlacementHeight(x, z, points, index, ground)
  if (ground.distanceToRoad <= half + d.WORLD_CONFIG.terrainRoadCutMargin + cellSize * 2) {
    assert.equal(placement, ground.height)
    return
  }
  const gx = (x - minX) / stepX, gz = (z - minZ) / stepZ
  const ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz
  const x0 = minX + ix * stepX, z0 = minZ + iz * stepZ
  const expected = u + v <= 1
    ? vertex(x0, z0) * (1 - u - v) + vertex(x0 + stepX, z0) * u + vertex(x0, z0 + stepZ) * v
    : vertex(x0 + stepX, z0 + stepZ) * (u + v - 1)
      + vertex(x0 + stepX, z0) * (1 - v) + vertex(x0, z0 + stepZ) * (1 - u)
  assert.ok(Math.abs(placement - expected) < 1e-8, '植生が描画地形に接地していません')
  largestPlacementCorrection = Math.max(largestPlacementCorrection, Math.abs(placement - ground.height))
  placed++
}
let changed = 0, maxRelief = 0
for (let station = 0; station <= 6900; station += 50) {
  const p = d.getRoadRenderPointAtDistance(station)
  for (const offset of [-100, -50, -25, -10, 0, 10, 25, 50, 100]) {
    const x = p.x + Math.cos(p.heading) * offset, z = p.z - Math.sin(p.heading) * offset
    const projection = d.getNearestRouteProjection(x, z, points, index)
    const half = d.getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2
    assert.notEqual(d.getShizuokaGroundHeight(x, z), null, '道路周辺に標高の欠損があります')
    const relief = d.getShizuokaTerrainRelief(x, z, points, projection.nearestDistanceMeters, projection.nearestDistance, half)
    if (projection.nearestDistance <= half + 3) assert.equal(relief, 0, '道路と側溝付近の高さが変わっています')
    const ground = d.getTerrainHeight(x, z, points, index)
    assert.ok(Number.isFinite(ground.height))
    verifyPlacement(x, z, ground)
    if (Math.abs(relief) > 0.1) changed++
    maxRelief = Math.max(maxRelief, Math.abs(relief))
  }
}
assert.ok(placed > 400, '地形三角形の接地検証が不足しています')
assert.ok(changed > 400, '公開標高が地表に反映されていません')
console.log(`静岡県地表検証成功: 元タイル照合 平均${mean.toFixed(3)}m・95%点${p95.toFixed(3)}m / 地表変化${changed}点・最大${maxRelief.toFixed(2)}m`)
console.log(`植生接地検証成功: ${placed}点 / 最大補正${largestPlacementCorrection.toFixed(3)}m`)
