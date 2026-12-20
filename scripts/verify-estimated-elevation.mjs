import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { getEstimatedRouteHeight } from './estimatedElevation'
      export { SHIZUOKA_ROAD_PROFILE } from './shizuokaRoadProfile'
      export { ROAD_RENDER_POINTS, createRoadRenderPoints } from './roadGeometry'
      export { ROAD_CENTERLINE_POINTS, ROUTE_POINTS, HISTORIC_TOLL_SITES, TUNNEL } from './route'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const height = d.getEstimatedRouteHeight, profile = d.SHIZUOKA_ROAD_PROFILE
assert.equal(profile.length, 700)
assert.equal(height(-100), 0)
assert.ok(Math.abs(height(8000) - 217.49843) < 1e-6, '従来の全体高低差が変わっています')
for (const p of [...d.ROAD_CENTERLINE_POINTS, ...d.ROUTE_POINTS, ...d.HISTORIC_TOLL_SITES]) {
  assert.ok(Math.abs(p.y - height(p.distanceMeters)) <= 0.00000051, `縦断と道路座標が不一致 ${p.distanceMeters}m`)
}
let renderError = 0
for (const p of d.ROAD_RENDER_POINTS) {
  renderError = Math.max(renderError, Math.abs(p.y - height(p.distanceMeters)))
}
assert.ok(renderError <= 0.00000051, '描画道路が推定縦断から離れています')
// 独自の道路点を渡した場合は、その高さの補間を維持する。
const custom = d.createRoadRenderPoints([
  { distanceMeters: 0, x: 0, y: 30, z: 0 },
  { distanceMeters: 10, x: 10, y: 40, z: 0 },
])
for (const p of custom) assert.ok(Math.abs(p.y - (30 + p.distanceMeters)) < 1e-8)
for (const [distance, value] of profile) {
  assert.ok(Math.abs(height(distance) - value) < 1e-8, '縦断の節点が一致しません')
  if (distance <= 0 || distance >= profile.at(-1)[0]) continue
  const before = (height(distance) - height(distance - 0.001)) / 0.001
  const after = (height(distance + 0.001) - height(distance)) / 0.001
  assert.ok(Math.abs(before - after) < 0.0001, '縦断勾配が不連続です')
}
let descent = 0, minGrade = Infinity, maxGrade = -Infinity
for (let distance = 0; distance < Math.floor(profile.at(-1)[0]); distance += 1) {
  const grade = height(distance + 1) - height(distance)
  minGrade = Math.min(minGrade, grade); maxGrade = Math.max(maxGrade, grade)
  if (grade < 0) descent -= grade
  assert.ok(grade >= -0.12 && grade <= 0.12, '推定縦断の勾配が過大です')
}
assert.ok(descent > 15 && minGrade < -0.03 && maxGrade > 0.06, '登り途中の起伏が不足しています')
const csv = (await readFile(new URL('../docs/data/shizuoka-ground-profile.csv', import.meta.url), 'utf8'))
  .trim().split('\n').slice(1).map((row) => row.split(',').map(Number))
const correction = 217.49843 - (csv.at(-1)[1] - csv[0][1])
const errors = csv.filter(([s]) => s < 5650 || s > 5780).map(([s, h]) =>
  Math.abs(height(s) - (h - csv[0][1] + correction * s / csv.at(-1)[0])))
const mean = errors.reduce((sum, e) => sum + e, 0) / errors.length
assert.ok(mean < 1, '平滑化した縦断が公開地表から離れすぎています')
console.log(`推定縦断検証成功: 高低差217.50m / 勾配${(minGrade * 100).toFixed(2)}〜${(maxGrade * 100).toFixed(2)}% / 下り計${descent.toFixed(2)}m / 地表照合平均差${mean.toFixed(3)}m（隧道除外） / 描画差${renderError.toFixed(3)}m`)
