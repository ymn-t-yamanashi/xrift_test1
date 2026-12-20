import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { contents: "export * from './fujiLandscape'", resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const fuji = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const geometry = fuji.createFujiGeometry()
const position = geometry.getAttribute('position'), color = geometry.getAttribute('color')
assert.equal(position.count, color.count)
assert.ok([...position.array, ...color.array].every(Number.isFinite))
geometry.computeBoundingBox()
let maximumRadius = 0
for (let i = 0; i < position.count; i += 1) {
  maximumRadius = Math.max(maximumRadius, Math.hypot(position.getX(i), position.getZ(i)))
}
assert.ok(Math.abs(geometry.boundingBox.max.y - 3776) < 0.01)
assert.ok(geometry.boundingBox.min.y < -2000, '山麓の外縁が地平線の下まで届きません')
for (const [x, y, z] of [[0, 1.6, 0], [2400, 219, 600]]) {
  const p = fuji.getFujiProjection(x, y, z)
  const bearing = Math.atan2(p.x - x, z - p.z) * 180 / Math.PI
  const summitY = p.y + 3776 * p.scale
  const elevation = Math.atan2(summitY - y, fuji.FUJI_VIEW_DISTANCE) * 180 / Math.PI
  assert.ok(bearing > 28 && bearing < 34, '富士山の方位が範囲外です')
  assert.ok(elevation > 3.7 && elevation < 4.3, '富士山の仰角が範囲外です')
  assert.ok(fuji.FUJI_VIEW_DISTANCE + maximumRadius * p.scale < 4000, '遠クリップ面を越えています')
}
geometry.dispose()
console.log('富士山遠景検証成功: 標高3776m / 方位・仰角 / 山肌と雪の頂点色')
