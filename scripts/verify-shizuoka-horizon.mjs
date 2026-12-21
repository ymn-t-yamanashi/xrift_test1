import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './shizuokaHorizon'
      export * from './shizuokaHorizonData'
      export * from './roadGeometry'
      export * from './terrainHeight'
      export * from './routeSpatialIndex'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
assert.equal(d.HORIZON_HEIGHTS.length, d.HORIZON_GRID.width * d.HORIZON_GRID.height)
// 北側の既存範囲には欠損がない。南側の海域などは欠損値を保持する。
assert.ok(d.HORIZON_HEIGHTS.slice(0, d.HORIZON_GRID.width * 104).every((v) => v !== -32768))
// 産総研の元タイルを別途読み取った照合点。
for (const [x, z, height] of [[-220, -1830, 18.3], [500, -1230, 52.9], [1500, -830, 85.4], [2500, -430, 175.7]]) {
  assert.ok(Math.abs(d.getHorizonGroundHeight(x, z) - height) < 1e-6)
}
assert.equal(d.getHorizonGroundHeight(-621, -1000), null)
const points = d.ROAD_RENDER_POINTS, bounds = d.getHorizonSeamBounds(points)
const routeIndex = d.createRouteSegmentIndex(points)
const geometry = d.createShizuokaHorizonGeometry(points)
const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal')
const index = geometry.getIndex()
assert.ok(index && index.count % 3 === 0)
for (const name of ['position', 'normal', 'uv', 'color']) {
  assert.ok([...geometry.getAttribute(name).array].every(Number.isFinite))
}
for (let i = 0; i < normal.count; i++) assert.ok(normal.getY(i) > 0, '遠景の面が裏返っています')
let seamCount = 0, maxSeamError = 0
for (let i = 0; i < position.count; i++) {
  const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
  if (Math.abs(z - bounds.z) > 0.001 || x < bounds.minX - 0.001 || x > bounds.maxX + 0.001) continue
  const expected = d.getTerrainHeight(x, bounds.z, points, routeIndex).height
  maxSeamError = Math.max(maxSeamError, Math.abs(y - expected))
  seamCount++
}
assert.ok(seamCount > 500 && maxSeamError < 0.001, '既存地形との境界に段差があります')
assert.ok([...index.array].every((i) => i >= 0 && i < position.count))
geometry.dispose()
console.log(`北側公開地形検証成功: ${seamCount}境界点 / 最大差${maxSeamError.toFixed(6)}m / 元標高4点照合`)
