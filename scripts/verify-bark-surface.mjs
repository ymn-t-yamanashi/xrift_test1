import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './barkSurface'; export { createTreeWoodGeometry } from './forestGeometry'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
let periodicError = 0, horizontalChange = 0, verticalChange = 0
const difference = (a, b) => Math.abs(a[0] - b[0])
for (let i = 0; i < 256; i++) {
  const u = (i + 0.37) / 256, v = ((i * 73) % 256 + 0.23) / 256
  const c = d.getBarkSurfaceColor(u, v)
  for (const [a, b] of [[c, d.getBarkSurfaceColor(u + 1, v)], [c, d.getBarkSurfaceColor(u, v - 1)]]) {
    for (let k = 0; k < 3; k++) periodicError = Math.max(periodicError, Math.abs(a[k] - b[k]))
  }
  horizontalChange += difference(c, d.getBarkSurfaceColor(u + 0.012, v))
  verticalChange += difference(c, d.getBarkSurfaceColor(u, v + 0.012))
}
assert.ok(periodicError < 1e-7, `周期境界 ${periodicError}`)
assert.ok(horizontalChange > verticalChange * 1.6, '樹皮の縦方向の繊維が不明瞭です')
const pixels = d.createBarkSurfacePixels()
assert.equal(pixels.length, d.BARK_TEXTURE_WIDTH * d.BARK_TEXTURE_HEIGHT * 4)
let min = 255, max = 0
for (let i = 0; i < pixels.length; i += 4) {
  assert.equal(pixels[i + 3], 255)
  min = Math.min(min, pixels[i]); max = Math.max(max, pixels[i])
}
assert.ok(max - min >= 35 && min > 35 && max < 155)
const texture = d.createBarkTexture()
assert.deepEqual(texture.image.data, pixels)
assert.equal(texture.colorSpace, 'srgb')
assert.equal(texture.wrapS, texture.wrapT)
assert.equal(texture.generateMipmaps, true)
texture.dispose()

const { Vector3 } = await import('../nihondaira-world/node_modules/three/build/three.module.js')
const wood = d.createTreeWoodGeometry(false)
const pos = wood.getAttribute('position'), normals = wood.getAttribute('normal'), uv = wood.getAttribute('uv')
assert.equal(wood.getIndex().count / 3, 48)
assert.equal(pos.count, 35)
for (let ring = 0; ring < 5; ring++) {
  const a = ring * 7, b = a + 6
  assert.ok(new Vector3().fromBufferAttribute(pos, a).distanceTo(new Vector3().fromBufferAttribute(pos, b)) < 1e-7)
  assert.ok(new Vector3().fromBufferAttribute(normals, a).distanceTo(new Vector3().fromBufferAttribute(normals, b)) < 1e-7)
  assert.equal(uv.getX(a), 0); assert.equal(uv.getX(b), 1)
  assert.ok(Math.abs(uv.getY(a) - pos.getY(a) / d.BARK_TEXTURE_HEIGHT_METERS) < 1e-6)
}
const idx = wood.getIndex()
let outward = 0
for (let i = 0; i < idx.count; i += 3) {
  const a = new Vector3().fromBufferAttribute(pos, idx.getX(i))
  const b = new Vector3().fromBufferAttribute(pos, idx.getX(i + 1))
  const c = new Vector3().fromBufferAttribute(pos, idx.getX(i + 2))
  const face = b.clone().sub(a).cross(c.clone().sub(a))
  const radial = new Vector3(a.x + b.x + c.x, 0, a.z + b.z + c.z)
  if (face.dot(radial) > 0) outward++
}
assert.equal(outward, 48, '幹の面が内側を向いています')
wood.dispose()
console.log(`樹皮検証成功: 赤画素${min}〜${max} / 横縦変化比${(horizontalChange / verticalChange).toFixed(2)} / 幹48三角形 / 周期誤差${periodicError.toExponential(2)}`)
