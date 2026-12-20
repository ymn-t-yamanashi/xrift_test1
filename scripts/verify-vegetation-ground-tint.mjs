import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: "export * from './vegetationGroundTint'; export * from './vegetationMap'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const { getVegetationGroundTint: tint, getVegetationKind: kind } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const expected = { T: [1.19, 0.82, 0.76], B: [0.88, 0.89, 0.70], O: [1.07, 0.94, 0.82],
  C: [0.72, 0.77, 0.70], F: [0.79, 0.81, 0.69], U: [1.15, 0.91, 1.65],
  S: [0.91, 0.95, 0.76], X: [1, 1, 1] }
const found = new Set()
for (let z = -204; z < 2044; z += 12) for (let x = -124; x < 2624; x += 12) {
  const k = kind(x, z, 5)
  if (!k || found.has(k)) continue
  const actual = tint(x, z)
  actual.forEach((v, i) => assert.ok(Math.abs(v - expected[k][i]) < 1e-8, `${k}: ${actual}`))
  found.add(k)
}
for (const k of Object.keys(expected)) assert.ok(found.has(k), `区画を検証できません: ${k}`)
assert.deepEqual(tint(-141, 0), [1, 1, 1])
assert.deepEqual(tint(2640, 0), [1, 1, 1])
for (let x = -136; x < 2640; x += 7) {
  const a = tint(x - 0.00001, 700), b = tint(x + 0.00001, 700)
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.00001, '地表色の境界が不連続です'))
}
console.log(`植生地表色検証成功: ${[...found].sort().join(', ')} / 境界補間 / 範囲外`)
