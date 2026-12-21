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
const normals = surface.createRoadNormalPixels()
const normalSize = surface.ROAD_SURFACE_TEXTURE_SIZE
assert.equal(normals.length, normalSize * normalSize * 4)
assert.deepEqual(normals, surface.createRoadNormalPixels())
let slopeSquared = 0, meanX = 0, meanY = 0, seamDifference = 0, interiorDifference = 0
let verticalSeamDifference = 0, verticalInteriorDifference = 0
for (let y = 0; y < normalSize; y++) for (let x = 0; x < normalSize; x++) {
  const i = (y * normalSize + x) * 4
  const nx = normals[i] / 127.5 - 1, ny = normals[i + 1] / 127.5 - 1, nz = normals[i + 2] / 127.5 - 1
  assert.equal(normals[i + 3], 255)
  assert.ok(nz > 0.95 && Math.abs(Math.hypot(nx, ny, nz) - 1) < 0.008, '法線の向きと長さ')
  slopeSquared += nx * nx + ny * ny; meanX += nx; meanY += ny
  const right = (y * normalSize + (x + 1) % normalSize) * 4
  const difference = Math.abs(normals[i] - normals[right]) + Math.abs(normals[i + 1] - normals[right + 1])
  if (x === normalSize - 1) seamDifference += difference
  else interiorDifference += difference
  const below = (((y + 1) % normalSize) * normalSize + x) * 4
  const vertical = Math.abs(normals[i] - normals[below]) + Math.abs(normals[i + 1] - normals[below + 1])
  if (y === normalSize - 1) verticalSeamDifference += vertical
  else verticalInteriorDifference += vertical
}
const normalCount = normalSize * normalSize
const normalRms = Math.sqrt(slopeSquared / normalCount)
assert.ok(normalRms > 0.045 && normalRms < 0.12, '骨材の凹凸が範囲外')
assert.ok(Math.abs(meanX / normalCount) < 0.01 && Math.abs(meanY / normalCount) < 0.01, '法線の偏り')
assert.ok(seamDifference / normalSize < interiorDifference / (normalSize * (normalSize - 1)) * 1.5, '法線の周期境界')
assert.ok(verticalSeamDifference / normalSize < verticalInteriorDifference / (normalSize * (normalSize - 1)) * 1.5, '法線の縦周期境界')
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
  assert.ok(tint.every((value) => Number.isFinite(value) && value > 0.81 && value < 1.15))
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
console.log(`舗装色検証成功: 平均 ${mean.toFixed(2)} / 画素標準偏差 ${deviation.toFixed(2)} / 広域色標準偏差 ${blockDeviation.toFixed(2)} / 法線傾斜RMS ${normalRms.toFixed(3)}`)
