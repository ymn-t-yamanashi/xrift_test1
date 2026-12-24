import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export { getTerrainSlopeTint } from './terrainTint'
    export { getTerrainHeight } from './terrainHeight'
    export { ROAD_CENTERLINE_POINTS } from './route'
    export { createRouteSegmentIndex } from './routeSpatialIndex'
  ` },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const { getTerrainSlopeTint, getTerrainHeight, ROAD_CENTERLINE_POINTS: route, createRouteSegmentIndex } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const index = createRouteSegmentIndex(route)
let flat = 0, steep = 0, maximumExposure = 0
for (let i = 0; i < route.length; i += 2) {
  const point = route[i]
  for (const offset of [-30, -15, 15, 30]) {
    const x = point.x + offset, z = point.z
    const height = (xx, zz) => getTerrainHeight(xx, zz, route, index).height
    const dx = (height(x + 2.5, z) - height(x - 2.5, z)) / 5
    const dz = (height(x, z + 2.5) - height(x, z - 2.5)) / 5
    const normalY = 1 / Math.hypot(1, dx, dz)
    const tint = getTerrainSlopeTint(x, z, normalY)
    assert.ok(tint.every(Number.isFinite))
    assert.ok(tint[0] >= 1 && tint[0] <= 1.12 && tint[1] >= 0.90 && tint[2] >= 0.77)
    if (normalY >= 0.82) { assert.deepEqual(tint, [1, 1, 1]); flat++ }
    // 0.6の法線と色むらの最小値から得られる青係数の上限。
    if (normalY <= 0.6) { assert.ok(tint[2] < 0.906); steep++ }
    maximumExposure = Math.max(maximumExposure, 1 - tint[2])
    const nearby = getTerrainSlopeTint(x + 0.001, z, normalY + 0.00001)
    assert.ok(nearby.every((value, channel) => Math.abs(value - tint[channel]) < 0.0001))
  }
}
assert.ok(flat > 0 && steep > 0 && maximumExposure > 0.12, '実地形の平坦面と急斜面で色の差が必要です')
console.log(`斜面色検証成功: 平坦${flat}点 / 急斜面${steep}点 / 最大青係数差${maximumExposure.toFixed(3)}`)
