import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export { getRoadRenderPointAtDistance } from './roadGeometry';
    export { getEstimatedRouteHeight } from './estimatedElevation'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const road = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const rows = readFileSync(new URL('../docs/data/shizuoka-summit-render-profile.csv', import.meta.url), 'utf8')
  .trim().split('\n').slice(1).map(row => row.split(',').map(Number))
const origin = +readFileSync(new URL('../docs/data/shizuoka-lp-dense-profile.csv', import.meta.url), 'utf8')
  .split('\n')[1].split(',')[4]
let squared = 0, maximum = 0, count = 0, gradeChange = 0
for (const [s, x, z, ground] of rows) {
  const p = road.getRoadRenderPointAtDistance(s)
  assert.ok(Math.hypot(p.x - x, p.z - z) < 0.00002, `${s}mの照合位置を再生成してください`)
  // 整数メートルの生成標本からずらした地点で比較する。
  if (Math.abs(s % 1 - 0.5) > 1e-6) continue
  const error = road.getEstimatedRouteHeight(s) + origin - ground
  squared += error * error; maximum = Math.max(maximum, Math.abs(error)); count++
  if (s + 0.5 <= rows.at(-1)[0]) {
    const before = road.getEstimatedRouteHeight(s - 0.5), after = road.getEstimatedRouteHeight(s + 0.5)
    gradeChange = Math.max(gradeChange, Math.abs(after - 2 * road.getEstimatedRouteHeight(s) + before) * 4)
  }
}
const rmse = Math.sqrt(squared / count)
assert.ok(count >= 120 && rmse < 0.08 && maximum < 0.25, `山頂縦断 RMSE ${rmse}m / 最大 ${maximum}m`)
assert.ok(gradeChange < 0.0065, `山頂縦断の勾配変化 ${gradeChange}`)
console.log(`山頂縦断検証成功: ${count}点 / LP地表との差 RMSE ${rmse.toFixed(4)}m / 最大 ${maximum.toFixed(3)}m`)
