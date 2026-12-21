import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
    contents: "export { getShizuokaRoadsideGroundHeight } from './shizuokaTerrain'",
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { getShizuokaRoadsideGroundHeight } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
)
const rows = (await readFile(new URL('../docs/data/shizuoka-roadside-lp-check.csv', import.meta.url), 'utf8'))
  .trim().split('\n').slice(1).map(row => row.split(',').map(Number))
assert.ok(rows.length >= 1900, '県LPの照合点が不足しています')
const errors = []
for (const [x, z, source] of rows) {
  const height = getShizuokaRoadsideGroundHeight(x, z)
  assert.notEqual(height, null, '道路沿いの照合点に欠損があります')
  errors.push(Math.abs(height - source))
}
const rmse = Math.sqrt(errors.reduce((sum, e) => sum + e * e, 0) / errors.length)
const sorted = [...errors].sort((a, b) => a - b)
const p95 = sorted[Math.floor(sorted.length * 0.95)]
assert.ok(rmse < 0.23, `県LPに対するRMSEが大きすぎます ${rmse}`)
assert.ok(p95 < 0.43, `県LPに対する95%点が大きすぎます ${p95}`)
console.log(`県LP地表照合成功 ${rows.length}点 / RMSE ${rmse.toFixed(3)}m / 95%点 ${p95.toFixed(3)}m`)
