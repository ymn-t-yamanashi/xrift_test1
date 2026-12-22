import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './historicTollMarker'; export * from './routeSpatialIndex';
    export { HISTORIC_TOLL_SITES } from './route'; export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry';
    export { getRoadSurfaceWidthAtDistance } from './constants'; export { getTerrainPlacementHeight } from './terrainPlacement';
    export { getTerrainHeight } from './terrainHeight'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points), marker = d.HISTORIC_TOLL_MARKER
assert.equal(d.HISTORIC_TOLL_SITES.length, 2)
let minimum = Infinity, maxGroundShift = 0
for (const site of d.HISTORIC_TOLL_SITES) {
  const { position: [x, y, z], yaw } = d.getHistoricTollMarkerPlacement(points, index, site.distanceMeters)
  const center = d.getRoadRenderPointAtDistance(site.distanceMeters, points)
  const groundAt = (px, pz) => d.getTerrainPlacementHeight(px, pz, points, index, d.getTerrainHeight(px, pz, points, index))
  assert.ok(Math.abs(y - groundAt(x, z)) < 1e-8)
  maxGroundShift = Math.max(maxGroundShift, Math.abs(y - center.y))
  for (const dx of [-0.065, 0.065]) for (const dz of [-0.065, 0.065]) {
    const px = x + Math.cos(yaw) * dx + Math.sin(yaw) * dz
    const pz = z - Math.sin(yaw) * dx + Math.cos(yaw) * dz
    assert.ok(y - marker.embedMeters < groundAt(px, pz), '支柱の底が地表より上にあります')
  }
  for (let k = 0; k <= 20; k++) {
    const lateral = (k / 20 - 0.5) * marker.boardWidth
    const px = x + Math.cos(yaw) * lateral, pz = z - Math.sin(yaw) * lateral
    const projection = d.getNearestRouteProjection(px, pz, points, index)
    const clearance = projection.nearestDistance - d.getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2
    minimum = Math.min(minimum, clearance)
    assert.ok(clearance > 1.3, '案内板が道路に近すぎます')
  }
  const before = d.getRoadRenderPointAtDistance(Math.max(0, site.distanceMeters - 3), points)
  const after = d.getRoadRenderPointAtDistance(site.distanceMeters + 3, points)
  const length = Math.hypot(after.x - before.x, after.z - before.z)
  const facing = (Math.sin(yaw) * (after.x - before.x) + Math.cos(yaw) * (after.z - before.z)) / length
  assert.ok(facing > 0.99, '両面の案内板が道路方向を向いていません')
}
console.log(`旧料金所案内検証成功 2地点 / 道路端余裕最小${minimum.toFixed(2)}m / 道路高と地表の差最大${maxGroundShift.toFixed(2)}m`)
