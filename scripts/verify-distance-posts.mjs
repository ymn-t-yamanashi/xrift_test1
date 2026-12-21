import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './distancePosts'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
      export { ROUTE_POINTS, TUNNEL } from './route'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { getTerrainHeight } from './terrainHeight'
      export { getTerrainPlacementHeight } from './terrainPlacement'
      export { TUNNEL_INNER_HALF_WIDTH } from './tunnelTerrain'
      export { Vector3 } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const ground = (x, z) => d.getTerrainPlacementHeight(x, z, points, index, d.getTerrainHeight(x, z, points, index))
const posts = d.createDistancePostPlacements(points, d.ROUTE_POINTS, ground)
assert.equal(posts.length, 70)
assert.deepEqual(posts.map(p => p.distance), Array.from({ length: 70 }, (_, i) => i * 100))
assert.equal(posts.filter(p => p.mounted).length, 1)
for (const post of posts) {
  assert.ok([post.x, post.y, post.z, post.yaw].every(Number.isFinite))
  const center = d.getRoadRenderPointAtDistance(post.distance, points)
  if (post.mounted) {
    assert.ok(post.distance >= d.TUNNEL.fromMeters && post.distance <= d.TUNNEL.toMeters)
    assert.equal(post.y, center.y)
    assert.ok(Math.abs(Math.hypot(post.x - center.x, post.z - center.z) - (d.TUNNEL_INNER_HALF_WIDTH - 0.055)) < 1e-8)
  } else {
    assert.ok(Math.abs(post.y - ground(post.x, post.z)) < 1e-8, '距離標が地表から離れています')
    const projection = d.getNearestRouteProjection(post.x, post.z, points, index)
    assert.ok(projection.nearestDistance > d.getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2 + 0.3,
      `距離標が道路へ侵入しています ${post.distance}m`)
  }
}
const geometry = d.createDistancePostLabelGeometry(posts)
const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), normal = geometry.getAttribute('normal')
assert.equal(position.count, posts.length * 8)
assert.equal(geometry.getIndex().count, posts.length * 12)
const tiles = []
for (const [i, post] of posts.entries()) {
  const tile = d.getDistancePostTile(i, posts.length)
  assert.ok(tile.u0 > 0 && tile.u1 < 1 && tile.v0 > 0 && tile.v1 < 1)
  for (const other of tiles) assert.ok(tile.u1 < other.u0 || tile.u0 > other.u1 || tile.v1 < other.v0 || tile.v0 > other.v1,
    '距離標の画像領域が重なっています')
  tiles.push(tile)
  for (const [faceIndex, face] of [-1, 1].entries()) {
    const v = i * 8 + faceIndex * 4
    assert.ok(Math.abs(uv.getX(v) - tile.u0) < 1e-6 && Math.abs(uv.getY(v) - tile.v0) < 1e-6)
    const facing = new d.Vector3(normal.getX(v), normal.getY(v), normal.getZ(v))
    const expected = new d.Vector3(Math.sin(post.yaw) * face, 0, Math.cos(post.yaw) * face)
    assert.ok(facing.dot(expected) > 0.999, '距離標の文字面が裏を向いています')
  }
}
geometry.dispose()
console.log(`距離標検証成功: ${posts.length}本・100m間隔 / 隧道壁面1枚 / 両面文字・地表接続`)
