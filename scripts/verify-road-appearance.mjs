import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: "export * from './roadSurface'; export * from './shizuokaRoadAppearance'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', write: false })
const road = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const correction = road.getRoadAppearanceCorrection
for (let i = 0; i < road.ROAD_APPEARANCE.length; i++) {
  const [station, left, right] = road.ROAD_APPEARANCE[i]
  assert.ok(Math.abs(left) <= 75 && Math.abs(right) <= 75)
  if (i > 0) assert.equal(station - road.ROAD_APPEARANCE[i - 1][0], 5)
  assert.ok(Math.abs(correction(station, 0.75) - left / 1000) < 1e-9)
  assert.ok(Math.abs(correction(station, 0.25) - right / 1000) < 1e-9)
  assert.ok(Math.abs(correction(station + 0.001, 0.5) - correction(station, 0.5)) < 0.0001)
}
for (const s of [0, 10, 5650, 5700, 5780, 6600, 7000]) assert.equal(correction(s, 0.5), 0)
assert.ok(road.ROAD_APPEARANCE.filter(([, a, b]) => Math.abs(a - b) >= 20).length > 100)
console.log('路面明度補正検証成功')
