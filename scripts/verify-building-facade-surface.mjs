import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  entryPoints: [new URL('../nihondaira-world/src/buildingFacadeSurface.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const facade = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const { BUILDING_FACADE_SURFACE_PERIOD_METERS: period, BUILDING_FACADE_SURFACE_SIZE: size,
  sampleBuildingFacadeSurface: sample, createBuildingFacadeSurfacePixels: makePixels,
  createBuildingFacadeSurfaceTexture: makeTexture } = facade
assert.equal(period, 4)
assert.equal(size, 256)

// 境界の両側と負の UV でも同じ値になり、境界で跳ばないことを確認する。
let maxPeriodError = 0, maxBoundaryJump = 0
for (let i = 0; i < 512; i++) {
  const t = (i + 0.37) / 512, e = 1e-7
  for (const [a, b] of [
    [sample(-e, t), sample(1 - e, t)], [sample(t, -e), sample(t, 1 - e)],
    [sample(t - 2, t + 3), sample(t, t)],
  ]) maxPeriodError = Math.max(maxPeriodError, Math.abs(a - b))
  maxBoundaryJump = Math.max(maxBoundaryJump,
    Math.abs(sample(-e, t) - sample(e, t)), Math.abs(sample(t, -e) - sample(t, e)))
}
assert.ok(maxPeriodError < 1e-7, `周期誤差 ${maxPeriodError}`)
assert.ok(maxBoundaryJump < 0.02, `境界の不連続 ${maxBoundaryJump}`)

const pixels = makePixels()
assert.equal(pixels.length, size * size * 4)
assert.deepEqual(pixels, makePixels(), '画素生成が再現可能であること')
let min = 255, max = 0, sum = 0
for (let i = 0; i < pixels.length; i += 4) {
  const value = pixels[i]
  assert.equal(pixels[i + 1], value)
  assert.equal(pixels[i + 2], value)
  assert.equal(pixels[i + 3], 255)
  assert.ok(value >= 210 && value <= 255, `画素範囲外 ${value}`)
  min = Math.min(min, value); max = Math.max(max, value); sum += value
}
assert.ok(max - min >= 15, '表面の濃淡が不足しています')
// 目地付近が隣の面より暗いことを面全体の平均で確認する。
let joint = 0, face = 0
for (let i = 0; i < 512; i++) for (let row = 0; row < 4; row++) {
  const u = (i + 0.5) / 512
  joint += sample(u, row / 4)
  face += sample(u, row / 4 + 0.125)
}
const jointContrast = (face - joint) / (512 * 4)
assert.ok(jointContrast > 8 && jointContrast < 16, `横目地の濃淡 ${jointContrast}`)

const texture = makeTexture()
assert.equal(texture.image.width, size)
assert.equal(texture.image.height, size)
assert.deepEqual(texture.image.data, pixels)
assert.equal(texture.colorSpace, 'srgb')
assert.equal(texture.wrapS, texture.wrapT)
assert.equal(texture.generateMipmaps, true)
texture.dispose()
console.log(`外壁検証成功: ${size}×${size}, 周期 ${period}m, 画素 ${min}–${max}, 平均 ${(sum / (size * size)).toFixed(2)}, 横目地差 ${jointContrast.toFixed(2)}, 周期誤差 ${maxPeriodError.toExponential(2)}, 境界差 ${maxBoundaryJump.toExponential(2)}`)
