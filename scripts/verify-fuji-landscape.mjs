import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { contents: "export * from './fujiLandscape'; export * from './fujiElevationData'; export * from './fujiMeshIndices'", resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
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
assert.ok(index && index.count > 90000 && index.count < 0.8 * 57400 * 3)
// 元格子と簡略面の交差領域で高さ・色・被覆を照合する。
const size = axis.length, coverage = new Float64Array((size - 1) ** 2 * 2)
const xy = id => [position.getX(id), position.getZ(id)]
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const clip = (polygon, a, b) => {
  const result = []
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i], q = polygon[(i + 1) % polygon.length]
    const dp = cross(a, b, p), dq = cross(a, b, q)
    if (dp <= 1e-7) result.push(p)
    if ((dp < 0) !== (dq < 0)) {
      const t = dp / (dp - dq)
      result.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])])
    }
  }
  return result
}
const interpolate = (p, ids, read) => {
  const [a, b, c] = ids.map(xy), den = cross(a, b, c)
  const u = cross(p, b, c) / den, v = cross(a, p, c) / den
  return read(ids[0]) * u + read(ids[1]) * v + read(ids[2]) * (1 - u - v)
}
let heightError = 0, colorError = 0
for (let k = 0; k < index.count; k += 3) {
  const face = [index.getX(k), index.getX(k + 1), index.getX(k + 2)]
  const corners = face.map(xy)
  assert.ok(cross(...corners) < 0, '面の向きが反転しています')
  const xs = face.map(id => id % size), zs = face.map(id => Math.floor(id / size))
  for (let z = Math.min(...zs); z < Math.max(...zs); z++) for (let x = Math.min(...xs); x < Math.max(...xs); x++) {
    const a = z * size + x, b = a + 1, c = a + size, d = c + 1
    for (const [half, original] of [[0, [a, c, b]], [1, [b, c, d]]]) {
      let polygon = original.map(xy)
      for (let i = 0; i < 3; i++) polygon = clip(polygon, corners[i], corners[(i + 1) % 3])
      if (polygon.length < 3) continue
      const area = Math.abs(polygon.slice(1, -1).reduce((sum, p, i) => sum + cross(polygon[0], p, polygon[i + 2]), 0)) / 2
      coverage[(z * (size - 1) + x) * 2 + half] += area
      if (area < 1e-6) continue
      for (const p of polygon) {
        const height = id => position.getY(id)
        heightError = Math.max(heightError, Math.abs(interpolate(p, face, height) - interpolate(p, original, height)))
        for (const read of ['getX', 'getY', 'getZ']) {
          const channel = id => color[read](id)
          colorError = Math.max(colorError, Math.abs(interpolate(p, face, channel) - interpolate(p, original, channel)))
        }
      }
    }
  }
}
for (let z = 0; z < size - 1; z++) for (let x = 0; x < size - 1; x++) {
  const a = z * size + x
  const valid = Math.hypot((axis[x] + axis[x + 1]) / 2, (axis[z] + axis[z + 1]) / 2) <= 13000
    && [a, a + 1, a + size, a + size + 1].every(id => heights[id] !== -32768)
  const expected = valid ? (axis[x + 1] - axis[x]) * (axis[z + 1] - axis[z]) / 2 : 0
  for (let half = 0; half < 2; half++) {
    const actual = coverage[(z * (size - 1) + x) * 2 + half]
    assert.ok(Math.abs(actual - expected) < Math.max(1e-4, expected * 1e-8), '元格子の被覆が変化しました')
  }
}
assert.ok(heightError <= 2 * fuji.FUJI_MESH_HEIGHT_ERROR_METERS + 1e-3, `高さ差 ${heightError}m`)
assert.ok(colorError <= 2 * fuji.FUJI_MESH_COLOR_ERROR + 1e-5, `色差 ${colorError}`)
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
console.log(`富士山遠景検証成功: 公開標高 ${checked}点 / 57400→${index.count / 3}三角形 / 高さ差 ${heightError.toFixed(2)}m / 色差 ${colorError.toFixed(4)}`)
