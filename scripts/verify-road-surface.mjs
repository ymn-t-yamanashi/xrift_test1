import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: "export * from './roadSurface'",
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const surface = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const roughnessPixels = surface.createRoadRoughnessPixels()
assert.equal(roughnessPixels.length, 256 * 256 * 4)
assert.deepEqual(roughnessPixels, surface.createRoadRoughnessPixels())
for (let i = 0; i < 100; i += 1) {
  const u = i / 100, v = (i * 37 % 100) / 100
  const rough = surface.getRoadSurfaceRoughness(u, v)
  assert.ok(rough >= 0.72 && rough <= 0.98)
  assert.ok(Math.abs(rough - surface.getRoadSurfaceRoughness(u + 1, v)) < 1e-9)
  assert.ok(Math.abs(rough - surface.getRoadSurfaceRoughness(u, v + 1)) < 1e-9)
  const tint = surface.getRoadWeatheringTint(i * 17, u)
  assert.ok(tint.every((value) => Number.isFinite(value) && value > 0.86 && value < 1.13))
  const nearby = surface.getRoadWeatheringTint(i * 17 + 0.001, u)
  assert.ok(tint.every((value, channel) => Math.abs(value - nearby[channel]) < 0.0001))
}
assert.ok(Math.abs(surface.getRoadWeatheringTint(0, 0)[1] - surface.getRoadWeatheringTint(120, 0)[1]) > 0.005)
let trackDifference = 0
for (let i = 0; i < 100; i += 1) {
  trackDifference += surface.getRoadSurfaceRoughness(0.26, i / 100)
    - surface.getRoadSurfaceRoughness(0.36, i / 100)
}
assert.ok(trackDifference / 100 > 0.025, 'わだちの粗さ差が不足しています')
const size = surface.ROAD_SURFACE_TEXTURE_SIZE
const pixels = surface.createRoadSurfacePixels()
assert.equal(pixels.length, size * size * 4)
assert.deepEqual(pixels, surface.createRoadSurfacePixels())
for (let i = 0; i < 100; i += 1) {
  const u = i / 100, v = (i * 37 % 100) / 100
  const tone = surface.getRoadSurfaceTone(u, v)
  assert.ok(Math.abs(tone - surface.getRoadSurfaceTone(u + 1, v)) < 1e-9)
  assert.ok(Math.abs(tone - surface.getRoadSurfaceTone(u, v + 1)) < 1e-9)
  assert.ok(Math.abs(surface.getRoadSurfaceTone(0.99999, v) - surface.getRoadSurfaceTone(0.00001, v)) < 0.02)
}
let sum = 0, square = 0, count = 0
const blocks = []
for (let y = 0; y < size; y += 16) for (let x = 0; x < size; x += 16) {
  let block = 0
  for (let dy = 0; dy < 16; dy += 1) for (let dx = 0; dx < 16; dx += 1) {
    const i = ((y + dy) * size + x + dx) * 4
    assert.equal(pixels[i + 3], 255)
    assert.equal(pixels[i] - pixels[i + 1], 2)
    const value = pixels[i]
    sum += value; square += value * value; count += 1; block += value
  }
  blocks.push(block / 256)
}
const mean = sum / count
const blockMean = blocks.reduce((a, b) => a + b, 0) / blocks.length
const blockDeviation = Math.sqrt(blocks.reduce((a, b) => a + (b - blockMean) ** 2, 0) / blocks.length)
const deviation = Math.sqrt(square / count - mean * mean)
assert.ok(mean > 115 && mean < 121)
assert.ok(deviation > 3 && deviation < 9)
assert.ok(blockDeviation > 0.8 && blockDeviation < 5)
console.log(`舗装色検証成功: 平均 ${mean.toFixed(2)} / 画素標準偏差 ${deviation.toFixed(2)} / 広域色標準偏差 ${blockDeviation.toFixed(2)}`)
