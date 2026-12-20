import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './terrainReferenceHeight'
      export * from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
// 折返しの基準補間を、意図的に大きな高さ差を設けた路線で検証する。
const points = data.ROAD_RENDER_POINTS.map((p) => ({ ...p, y: p.y + (p.distanceMeters > 4000 ? 80 : 0) }))
const index = data.createRouteSegmentIndex(points)
const center = data.getRoadRenderPointAtDistance(3400)
const sample = (x, z) => {
  const projection = data.getNearestRouteProjection(x, z, points, index)
  const height = data.getTerrainReferenceHeight(x, z, points,
    projection.nearestHeight, projection.nearestDistance, 3.5)
  return { height, raw: projection.nearestHeight, distance: projection.nearestDistance }
}
let rawJump = 0, smoothJump = 0
for (let x = center.x - 250; x <= center.x + 250; x += 5) {
  for (let z = center.z - 250; z <= center.z + 250; z += 5) {
    const a = sample(x, z)
    for (const [dx, dz] of [[5, 0], [0, 5]]) {
      const b = sample(x + dx, z + dz)
      if (a.distance > 100 && b.distance > 100) {
        rawJump = Math.max(rawJump, Math.abs(a.raw - b.raw))
        smoothJump = Math.max(smoothJump, Math.abs(a.height - b.height))
      }
    }
  }
}
assert.ok(rawJump > 25, '折返し間の基準高さの跳躍を検出できません')
assert.ok(smoothJump < rawJump * 0.5, '折返し間の高さ跳躍が十分に緩和されていません')
for (let distance = 0; distance < 6900; distance += 100) {
  const point = data.getRoadRenderPointAtDistance(distance)
  for (const offset of [-5, 0, 5]) {
    const a = sample(point.x + offset, point.z)
    if (a.distance <= 6.5) assert.equal(a.height, a.raw, '道路直近の高さが変わっています')
  }
}
console.log(`地表基準高さ検証成功: 遠方5m間の最大差 ${rawJump.toFixed(2)}→${smoothJump.toFixed(2)}m / 道路直近を保持`)
