import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  entryPoints: [new URL('../nihondaira-world/bench/frameSamples.ts', import.meta.url).pathname],
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const { FRAME_BUDGET_MS, FrameSamples } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const reference = samples => {
  const mean = key => samples.reduce((sum, s) => sum + s[key], 0) / samples.length
  const sorted = samples.map(s => s.interval).sort((a, b) => a - b)
  const percentile = p => sorted[Math.ceil(sorted.length * p) - 1]
  const frameMeanMs = mean('interval')
  return { frames: samples.length, frameMeanMs, frameP95Ms: percentile(0.95), frameP99Ms: percentile(0.99),
    frameMaxMs: percentile(1), overBudgetFraction: samples.filter(s => s.interval > FRAME_BUDGET_MS).length / samples.length,
    fpsFromMean: 1000 / frameMeanMs, renderSubmitMeanMs: mean('submit'), drawCalls: mean('calls'),
    triangles: mean('triangles'), geometries: mean('geometries'), textures: mean('textures') }
}
for (const count of [1, 16383, 16384, 16385, 70000]) {
  const samples = new FrameSamples(), original = []
  const counters = { submit: 0, calls: 0, triangles: 0, geometries: 0, textures: 0 }
  for (let i = 0; i < count; i++) {
    const interval = [FRAME_BUDGET_MS, FRAME_BUDGET_MS + 0.001, 2.4, 16, 3.1][i % 5]
    counters.submit = i % 13 / 10
    counters.calls = i % 300
    counters.triangles = i * 17
    counters.geometries = i % 91
    counters.textures = i % 19
    samples.push(interval, counters)
    original.push({ interval, ...counters })
  }
  assert.deepEqual(samples.summarize(), reference(original))
}
assert.throws(() => new FrameSamples().summarize())
console.log('フレーム集計検証成功 5件 / 区画境界・超過閾値を含む')
