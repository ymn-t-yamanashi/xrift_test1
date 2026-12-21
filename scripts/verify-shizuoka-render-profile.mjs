import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export { getRoadRenderPointAtDistance } from './roadGeometry'
    export { getEstimatedRouteHeight } from './estimatedElevation'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const road = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
let total = 0, squared = 0, maximum = 0, gradeSquared = 0, gradeCount = 0
const source = await readFile(new URL('../docs/data/shizuoka-render-profile.csv', import.meta.url), 'utf8')
const origin = +source.split('\n')[1].split(',')[3]
for (const split of ['profile', 'profile-audit']) {
  const csv = await readFile(new URL(`../docs/data/shizuoka-render-${split}.csv`, import.meta.url), 'utf8')
  const lines = csv.trim().split('\n')
  assert.equal(lines.shift(), 'station_m,world_x,world_z,lp_ground_m')
  assert.equal(lines.length, 6987)
  let previous = null, count = 0, sum = 0
  for (const line of lines) {
    const [station, x, z, ground] = line.split(',')
    const s = +station, p = road.getRoadRenderPointAtDistance(s)
    assert.ok(Math.hypot(p.x - +x, p.z - +z) < 0.000002, `描画位置が変わりました ${s}m`)
    // 生成には偶数mを使う。半mずらした別標本を最終監査に使う。
    if (split !== 'profile-audit' || ground === '' || s >= 5650 && s <= 5780) {
      previous = null
      continue
    }
    const error = road.getEstimatedRouteHeight(s) + origin - +ground
    sum += error * error; count++; maximum = Math.max(maximum, Math.abs(error))
    if (previous && Math.abs(s - previous.s - 1) < 1e-6) {
      const gradeError = error - previous.error
      gradeSquared += gradeError * gradeError; gradeCount++
    }
    previous = { s, error }
  }
  if (split === 'profile-audit') { total = count; squared = sum }
}
const rmse = Math.sqrt(squared / total), gradeRmse = Math.sqrt(gradeSquared / gradeCount)
assert.ok(total > 6700 && rmse < 0.036 && maximum < 0.35, `公開地表 RMSE ${rmse}m / 最大 ${maximum}m`)
assert.ok(gradeCount > 6600 && gradeRmse < 0.04, `1m勾配 RMSE ${gradeRmse}`)
console.log(`描画中心線の公開地表監査成功: ${total}点 / RMSE ${rmse.toFixed(4)}m / 最大 ${maximum.toFixed(3)}m / 1m勾配RMSE ${(gradeRmse * 100).toFixed(2)}%`)
