import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { contents: "export * from './fujiLandscape'; export * from './fujiElevationData'", resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const fuji = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const geometry = fuji.createFujiGeometry()
const position = geometry.getAttribute('position'), color = geometry.getAttribute('color')
const axis = fuji.FUJI_GRID_AXIS, heights = fuji.FUJI_GRID_HEIGHTS
assert.equal(heights.length, axis.length ** 2)
assert.equal(position.count, color.count)
assert.ok(position.array.every(Number.isFinite) && color.array.every(Number.isFinite))
geometry.computeBoundingBox()
assert.ok(geometry.boundingBox.max.y + fuji.FUJI_HEIGHT_DATUM > 3740, '公開標高の山頂がありません')
assert.ok(geometry.boundingBox.max.y + fuji.FUJI_HEIGHT_DATUM < 3800, '山頂標高が範囲外です')
assert.ok(geometry.boundingBox.min.y < -2000, '山麓の外縁が地平線の下まで届きません')
let checked = 0, maximumRadius = 0
for (let i = 0; i < position.count; i += 1) {
  const x = position.getX(i), z = position.getZ(i), radius = Math.hypot(x, z)
  maximumRadius = Math.max(maximumRadius, radius)
  if (radius < 10500) {
    assert.notEqual(heights[i], -32768, '山体に欠損があります')
    assert.ok(Math.abs(position.getY(i) + fuji.FUJI_HEIGHT_DATUM - heights[i] / 2) < 0.001)
    checked++
  }
}
assert.ok(checked > 20000)
const center = axis.indexOf(0), offset = axis.indexOf(2000)
assert.ok(Math.abs(heights[center * axis.length + offset] - heights[offset * axis.length + center]) > 20, '方角ごとの尾根が一致しています')
const index = geometry.getIndex()
assert.ok(index && index.count > 120000)
for (const [x, y, z] of [[0, 1.6, 0], [2400, 219, 600]]) {
  const p = fuji.getFujiProjection(x, y, z)
  const bearing = Math.atan2(p.x - x, z - p.z) * 180 / Math.PI
  const summitY = p.y + (geometry.boundingBox.max.y) * p.scale
  const elevation = Math.atan2(summitY - y, fuji.FUJI_VIEW_DISTANCE) * 180 / Math.PI
  assert.ok(bearing > 28 && bearing < 34, '富士山の方位が範囲外です')
  assert.ok(elevation > 3.7 && elevation < 4.3, '富士山の仰角が範囲外です')
  assert.ok(fuji.FUJI_VIEW_DISTANCE + maximumRadius * p.scale < 4000, '遠クリップ面を越えています')
}
geometry.dispose()
console.log(`富士山遠景検証成功: 公開標高 ${checked}点 / 方位・仰角 / 尾根・雪の頂点色`)
