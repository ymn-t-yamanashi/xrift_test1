import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { contents: "export * from './terrainSurface'", resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const surface = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const pixels = surface.createTerrainSurfacePixels()
const size = surface.TERRAIN_TEXTURE_SIZE
assert.equal(pixels.length, size * size * 4)
assert.deepEqual(pixels, surface.createTerrainSurfacePixels())
let low = Infinity, high = -Infinity, sum = 0, square = 0, count = 0
for (let y = 0; y < size; y += 8) for (let x = 0; x < size; x += 8) {
  const u = x / size, v = y / size
  const color = surface.getTerrainSurfaceColor(u, v)
  const repeated = surface.getTerrainSurfaceColor(u + 1, v + 1)
  assert.ok(color.every((value, i) => Math.abs(value - repeated[i]) < 1e-8))
  const index = (y * size + x) * 4
  assert.equal(pixels[index + 3], 255)
  const red = pixels[index]
  low = Math.min(low, red); high = Math.max(high, red)
  sum += red; square += red * red; count += 1
}
const deviation = Math.sqrt(square / count - (sum / count) ** 2)
assert.ok(high - low > 25 && deviation > 5 && deviation < 16, '草地と土の色差が不正です')
assert.ok(surface.TERRAIN_TEXTURE_METERS === 24)
console.log(`地表テクスチャ検証成功: 赤画素値 ${low}〜${high} / 標準偏差 ${deviation.toFixed(2)}`)
