import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './broadleafSurface'; export * from './forestGeometry'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const size = d.BROADLEAF_SURFACE_SIZE, pixels = d.createBroadleafSurfacePixels()
assert.equal(pixels.length, size * size * 4)
assert.deepEqual(pixels, d.createBroadleafSurfacePixels())
let opaque = 0, alphaSum = 0, greenSum = 0, greenSquared = 0, edgeDifference = 0, interiorDifference = 0
for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
  const i = (y * size + x) * 4, a = pixels[i + 3]
  if (a >= 107) opaque++
  alphaSum += a / 255
  greenSum += pixels[i + 1]; greenSquared += pixels[i + 1] ** 2
  const next = (y * size + (x + 1) % size) * 4
  const difference = Math.abs(pixels[i + 3] - pixels[next + 3])
  if (x === size - 1) edgeDifference += difference
  else interiorDifference += difference
}
const count = size * size, coverage = opaque / count, meanAlpha = alphaSum / count
const greenDeviation = Math.sqrt(greenSquared / count - (greenSum / count) ** 2)
assert.ok(coverage > 0.75 && coverage < 0.99, `葉の被覆率 ${coverage}`)
assert.ok(meanAlpha > 0.7, '縮小時に樹冠が消える可能性があります')
assert.ok(greenDeviation > 7, '葉群の明暗が不足しています')
assert.ok(edgeDifference / size < interiorDifference / (size * (size - 1)) * 2.5, '周期境界に目立つ継ぎ目があります')
const center = (size / 2 * size + size / 2) * 4
assert.equal(pixels[center + 3], 255)
const texture = d.createBroadleafSurfaceTexture()
assert.equal(texture.colorSpace, 'srgb')
assert.equal(texture.wrapS, texture.wrapT)
assert.equal(texture.generateMipmaps, true)
assert.deepEqual(texture.image.data, pixels)
for (const make of [d.createBroadleafCanopyGeometry, d.createDistantBroadleafCanopyGeometry]) {
  const geometry = make(), uv = geometry.getAttribute('uv')
  assert.ok(uv.array.every(Number.isFinite))
  assert.ok(uv.count > 0)
  geometry.dispose()
}
// 立体葉の付け根が葉群から離れて浮いていないことを確認する。
const { Vector3, Triangle } = await import('../nihondaira-world/node_modules/three/build/three.module.js')
const near = d.createBroadleafCanopyGeometry(), pos = near.getAttribute('position'), uv = near.getAttribute('uv')
const leafVertices = 16 * 3 * 4 * 3, bodyVertices = pos.count - leafVertices
const a = new Vector3(), b = new Vector3(), c = new Vector3(), root = new Vector3(), closest = new Vector3()
const triangle = new Triangle()
let maxRootDistance = 0
for (let i = bodyVertices; i < pos.count; i += 12) {
  root.fromBufferAttribute(pos, i)
  let distance = Infinity
  for (let j = 0; j < bodyVertices; j += 3) {
    a.fromBufferAttribute(pos, j); b.fromBufferAttribute(pos, j + 1); c.fromBufferAttribute(pos, j + 2)
    triangle.set(a, b, c).closestPointToPoint(root, closest)
    distance = Math.min(distance, root.distanceTo(closest))
  }
  maxRootDistance = Math.max(maxRootDistance, distance)
  for (let j = i; j < i + 12; j++) {
    assert.equal(uv.getX(j), d.BROADLEAF_LEAF_UV)
    assert.equal(uv.getY(j), d.BROADLEAF_LEAF_UV)
  }
}
assert.ok(maxRootDistance < 0.4, `葉の付け根と葉群の距離 ${maxRootDistance}`)
near.dispose()
texture.dispose()
console.log(`広葉樹の葉面検証成功: 被覆率${(coverage * 100).toFixed(1)}% / 平均アルファ${meanAlpha.toFixed(3)} / 緑の標準偏差${greenDeviation.toFixed(2)}`)
