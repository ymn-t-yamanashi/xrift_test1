import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { ESTIMATED_GRADE_PROFILE, getEstimatedRouteHeight } from './estimatedElevation'
      export { ROAD_CENTERLINE_POINTS, ROUTE_POINTS, HISTORIC_TOLL_SITES } from './route'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const height = data.getEstimatedRouteHeight
assert.equal(height(0), 0)
assert.equal(height(-100), 0)
assert.equal(height(8000), height(7000))
for (const point of [...data.ROAD_CENTERLINE_POINTS, ...data.ROUTE_POINTS, ...data.HISTORIC_TOLL_SITES]) {
  assert.ok(Math.abs(point.y - height(point.distanceMeters)) <= 0.00000051,
    `仮勾配と高さが一致しません ${point.distanceMeters}m`)
}
for (const { distanceMeters, grade } of data.ESTIMATED_GRADE_PROFILE.slice(1, -1)) {
  const before = (height(distanceMeters) - height(distanceMeters - 0.001)) / 0.001
  const after = (height(distanceMeters + 0.001) - height(distanceMeters)) / 0.001
  assert.ok(Math.abs(before - grade) < 1e-7 && Math.abs(after - grade) < 1e-7, '勾配が不連続です')
}
for (let distance = 0; distance < 7000; distance += 1) {
  const grade = height(distance + 1) - height(distance)
  assert.ok(grade >= -1e-9 && grade <= 0.050001, '仮勾配の範囲を超えています')
}
console.log('推定縦断検証成功: 全中心線・距離アンカー・料金所位置 / 勾配連続性 / 相対高さ')
