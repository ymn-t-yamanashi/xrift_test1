import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: "export * from './terrainTint'",
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { getTerrainTint } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
let min = Infinity, max = -Infinity, maxStep = 0, repeatDifference = 0, samples = 0
for (let x = -400; x <= 400; x += 5) {
  for (let z = -400; z <= 400; z += 5) {
    const tint = getTerrainTint(x, z)
    assert.deepEqual(tint, getTerrainTint(x, z))
    assert.ok(tint.every((v) => Number.isFinite(v) && v > 0.65 && v < 1.22))
    const neighbor = getTerrainTint(x + 5, z)
    const nearby = getTerrainTint(x + 0.0001, z)
    const repeated = getTerrainTint(x + 48, z)
    for (let channel = 0; channel < 3; channel += 1) {
      maxStep = Math.max(maxStep, Math.abs(tint[channel] - neighbor[channel]))
      assert.ok(Math.abs(tint[channel] - nearby[channel]) < 0.00001, '色の境界が不連続です')
    }
    min = Math.min(min, tint[0])
    max = Math.max(max, tint[0])
    repeatDifference += Math.abs(tint[0] - repeated[0])
    samples += 1
  }
}
assert.ok(max - min > 0.30, '広域の色変化が不足しています')
assert.ok(maxStep < 0.08, '隣接頂点の色変化が急すぎます')
assert.ok(repeatDifference / samples > 0.05, '48m周期の反復が残っています')
console.log(`地表色検証成功: 赤係数 ${min.toFixed(3)}〜${max.toFixed(3)} / 5m最大差 ${maxStep.toFixed(3)} / 48m平均差 ${(repeatDifference / samples).toFixed(3)}`)
