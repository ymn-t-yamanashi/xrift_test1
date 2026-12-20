import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { createGuardrailGeometry } from './guardrailGeometry'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { OBSERVED_WEATHERED_GUARDRAIL, isWeatheredGuardrailAt, hasGuardrailAt } from './roadFixtures'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const section = data.OBSERVED_WEATHERED_GUARDRAIL
assert.equal(data.isWeatheredGuardrailAt(section.fromDistanceMeters - 0.01, section.side), false)
assert.equal(data.isWeatheredGuardrailAt(section.fromDistanceMeters, section.side), true)
assert.equal(data.isWeatheredGuardrailAt(section.toDistanceMeters, section.side), false)
assert.equal(data.isWeatheredGuardrailAt(section.fromDistanceMeters, -section.side), false)
for (let station = section.fromDistanceMeters; station < section.toDistanceMeters; station += 1) {
  assert.ok(data.hasGuardrailAt(station + 0.5, section.side))
}
const { standard, weathered } = data.createGuardrailGeometry(data.ROAD_RENDER_POINTS)
assert.equal(standard.getAttribute('uv'), undefined, '全線に不要なUVを持たせています')
const positions = weathered.getAttribute('position')
const uv = weathered.getAttribute('uv')
assert.equal(positions.count, uv.count)
assert.ok(positions.count < 200 && positions.count > 0)
assert.ok([...uv.array].every((value) => Number.isFinite(value) && value >= -1e-6 && value <= 1 + 1e-6))
assert.equal(standard.getIndex().count > 0, true)
assert.equal(weathered.getIndex().count, (section.toDistanceMeters - section.fromDistanceMeters) * 108)
assert.ok([...weathered.getAttribute('normal').array].every(Number.isFinite))
console.log(`防護柵材質検証成功: ${section.fromDistanceMeters}〜${section.toDistanceMeters}m / ${positions.count}頂点のみUV / 全線UVなし`)
standard.dispose()
weathered.dispose()
