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
const lp = (await readFile(new URL('../docs/data/shizuoka-lp-dense-profile.csv', import.meta.url), 'utf8'))
  .trim().split('\n').slice(1).map(line => line.split(','))
const origin = +lp[0][4], end = +lp.at(-1)[4], length = +lp.at(-1)[0], observedRise = end - origin
assert.equal(profile.length, 1399)
for (let i = 1; i < profile.length - 1; i++) {
  assert.equal(profile[i][0], i * 5, '縦断節点は5m間隔である必要があります')
}
assert.equal(height(-100), 0)
assert.ok(Math.abs(height(length) - observedRise) < 1e-6, '公開LP格子の起終点高低差と一致しません')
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
const correction = observedRise - (csv.at(-1)[1] - csv[0][1])
const errors = csv.filter(([s]) => s < 5650 || s > 5780).map(([s, h]) =>
  Math.abs(height(s) - (h - csv[0][1] + correction * s / csv.at(-1)[0])))
const mean = errors.reduce((sum, e) => sum + e, 0) / errors.length
assert.ok(mean < 1, '平滑化した縦断が公開地表から離れすぎています')
assert.equal(lp.length, 6987)
const lpCorrection = height(length) - (end - origin)
assert.ok(Math.abs(lpCorrection) < 1e-6, '公開LP格子に旧モデルの高低差補正が加わっています')
let squared = 0, count = 0, maxGradeChange = 0, previousGrade = null
let segment = 0
for (const [station, x, z, mesh, ground, offset] of lp) {
  assert.match(mesh, /^\d{2}[A-Z]{2}\d{4}$/)
  const s = +station, route = d.ROAD_CENTERLINE_POINTS
  while (segment < route.length - 2 && route[segment + 1].distanceMeters < s) segment++
  const a = route[segment], b = route[segment + 1]
  const t = (s - a.distanceMeters) / (b.distanceMeters - a.distanceMeters)
  assert.ok(Math.hypot(+x - (a.x + (b.x - a.x) * t), +z - (a.z + (b.z - a.z) * t)) < 0.012,
    `LP照合位置と中心線が一致しません ${s}m`)
  if (ground === '') continue
  assert.ok(+offset <= 0.354, 'LP格子の位置が中心線から離れています')
  if (s % 2 !== 1 || (s >= 5650 && s <= 5780)) continue
  // 生成に使わなかった奇数メートルのLP格子で照合する。
  const error = height(s) - (+ground - origin + lpCorrection * s / length)
  squared += error * error; count++
}
for (let s = 0; s < Math.floor(length); s++) {
  const grade = height(s + 1) - height(s)
  if (previousGrade !== null) maxGradeChange = Math.max(maxGradeChange, Math.abs(grade - previousGrade))
  previousGrade = grade
}
const lpRmse = Math.sqrt(squared / count)
assert.ok(count > 3300 && lpRmse < 0.055, `未使用LP格子のRMSE ${lpRmse.toFixed(4)}m`)
assert.ok(maxGradeChange < 0.0065, '縦断勾配の変化が急すぎます')
console.log(`推定縦断検証成功: 公開LP高低差${observedRise.toFixed(2)}m / 勾配${(minGrade * 100).toFixed(2)}〜${(maxGrade * 100).toFixed(2)}% / 下り計${descent.toFixed(2)}m / 未使用LP格子RMSE ${lpRmse.toFixed(4)}m / 描画差${renderError.toFixed(3)}m`)
