import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: { contents: `export * from './guardrailSurface'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname }, bundle: true, format: 'esm', platform: 'node', write: false })
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const pixels = m.createGuardrailSurfacePixels()
assert.equal(pixels.length, m.GUARDRAIL_SURFACE_WIDTH * m.GUARDRAIL_SURFACE_HEIGHT * 4)
assert.deepEqual(pixels, m.createGuardrailSurfacePixels())
let rust = 0, lower = 0, upper = 0
for (let y = 0; y < m.GUARDRAIL_SURFACE_HEIGHT; y++) for (let x = 0; x < m.GUARDRAIL_SURFACE_WIDTH; x++) {
  const i = (y * m.GUARDRAIL_SURFACE_WIDTH + x) * 4
  assert.equal(pixels[i + 3], 255)
  if (pixels[i] - pixels[i + 2] > 20) rust++
  const s = (x + 0.5) / m.GUARDRAIL_SURFACE_WIDTH * m.GUARDRAIL_SURFACE_PERIOD_METERS
  const h = (y + 0.5) / m.GUARDRAIL_SURFACE_HEIGHT
  const amount = m.getGuardrailOxidation(s, h)
  assert.ok(amount >= 0 && amount <= 1)
  assert.ok(Math.abs(amount - m.getGuardrailOxidation(s + 32, h)) < 1e-10)
  if (h < 0.2) lower += amount
  if (h > 0.8) upper += amount
}
const fraction = rust / (pixels.length / 4)
assert.ok(fraction > 0.001 && fraction < 0.1, `酸化の面積 ${fraction}`)
assert.ok(lower > upper * 2, '下端の酸化が弱すぎます')
const posts = m.createGuardrailPostPixels()
assert.deepEqual(posts, m.createGuardrailPostPixels())
assert.equal(posts.length, m.GUARDRAIL_POST_TEXTURE_WIDTH * m.GUARDRAIL_POST_TEXTURE_HEIGHT * 4)
const brightness = (row) => {
  let sum = 0
  for (let x = 0; x < m.GUARDRAIL_POST_TEXTURE_WIDTH; x++) {
    const i = (row * m.GUARDRAIL_POST_TEXTURE_WIDTH + x) * 4
    sum += posts[i] + posts[i + 1] + posts[i + 2]
  }
  return sum / m.GUARDRAIL_POST_TEXTURE_WIDTH
}
assert.ok(brightness(32) < brightness(220) - 15, '地際の汚れが不足しています')
console.log(`防護柵表面検証成功 酸化色の面積 ${(fraction * 100).toFixed(2)}% / 周期・下端・再現性`)
