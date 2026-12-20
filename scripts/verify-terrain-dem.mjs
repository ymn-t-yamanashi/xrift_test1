import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './terrainDem'
      export * from './terrainDemData'
      export * from './terrainHeight'
      export * from './terrainHillside'
      export * from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
      export { getEstimatedRouteHeight } from './estimatedElevation'
      export { getRoadSurfaceWidthAtDistance } from './constants'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const g = d.TERRAIN_DEM_GRID
assert.equal(d.TERRAIN_DEM_RAW.length, g.width * g.depth)
assert.equal(d.TERRAIN_DEM_CORRECTION.length, g.width * g.depth)
assert.ok(d.TERRAIN_DEM_RAW.every(Number.isFinite) && d.TERRAIN_DEM_CORRECTION.every(Number.isFinite))
// 公開GeoTIFFを別途読み取った格子点の照合値。単位は0.1m。
for (const [column, row, expected] of [[0, 0, -74], [8, 12, 0], [50, 50, 1013], [100, 70, 1419], [141, 116, 26]]) {
  assert.equal(d.TERRAIN_DEM_RAW[row * g.width + column], expected, '公開標高の照合値が変わっています')
}
assert.equal(d.getDemTerrainHeight(g.minX - 1, g.minZ), undefined)
const x = g.minX + 50 * g.step, z = g.minZ + 50 * g.step
const v = (row, col) => (d.TERRAIN_DEM_RAW[row * g.width + col] + d.TERRAIN_DEM_CORRECTION[row * g.width + col]) / 10
assert.ok(Math.abs(d.getDemTerrainHeight(x + g.step / 2, z + g.step / 2)
  - (v(50, 50) + v(50, 51) + v(51, 50) + v(51, 51)) / 4) < 1e-8)

const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
let checked = 0, changed = 0, maxEdgeDifference = 0
for (let station = 0; station <= 6985; station += 25) {
  const p = d.getRoadRenderPointAtDistance(station)
  const center = d.getTerrainHeight(p.x, p.z, points, index)
  assert.ok(Math.abs(center.height - p.y + 0.08) < 0.02, '道路中心の高低差が変わっています')
  for (const side of [-1, 1]) for (const offset of [60, 100, 120]) {
    const px = p.x + Math.cos(p.heading) * offset * side
    const pz = p.z - Math.sin(p.heading) * offset * side
    const dem = d.getDemTerrainHeight(px, pz)
    assert.notEqual(dem, undefined, '対象地形が標高格子から外れています')
    const ground = d.getTerrainHeight(px, pz, points, index)
    const hillside = d.getHillsideTerrainRise(px, pz, points, ground.distanceToRoad,
      d.getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2)
    if (ground.distanceToRoad - d.getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2 >= 50) {
      assert.ok(Math.abs(ground.height - (dem - 0.08 + hillside)) < 1e-7)
      checked += 1
      if (Math.abs(ground.height - (p.y - 0.08)) > 5) changed += 1
    }
    maxEdgeDifference = Math.max(maxEdgeDifference, Math.abs(d.getDemTerrainHeight(px + 0.001, pz) - dem))
  }
}
assert.ok(checked > 1100 && changed > 500, '公開地形の反映範囲が不足しています')
assert.ok(maxEdgeDifference < 0.01, '格子補間が不連続です')
assert.ok(Math.abs(d.getEstimatedRouteHeight(7000) - 217.5) < 1e-8, '既存道路の高低差が変わっています')
console.log(`公開標高地形検証成功: ${g.width}×${g.depth}格子 / 道路外${checked}点 / 高低差5m超${changed}点 / 道路縦断維持`)
