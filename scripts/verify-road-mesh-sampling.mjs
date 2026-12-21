import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './roadMeshSampling'
      export { getRoadCrossfallHeight } from './roadCrossfall'
      export { ROAD_RENDER_POINTS, getRoadCorridorNormal } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance } from './constants'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, samples = d.getRoadMeshSampleIndices(points)
for (const distance of [2300, 2309, 2319, 2329, 2339, 2349]) {
  assert.equal(d.hasOrangeCenterLineAt(distance), false, '白破線区間に橙色線があります')
  const section = d.WHITE_CENTERLINE_SECTIONS.find(s => distance >= s.fromDistanceMeters && distance < s.toDistanceMeters)
  assert.ok(section && d.getWhiteCenterLineProgress(distance, section) < section.dashLengthMeters, '白破線の位相がずれています')
}
for (const distance of [2304, 2314, 2324, 2334, 2344]) {
  const section = d.WHITE_CENTERLINE_SECTIONS.find(s => distance >= s.fromDistanceMeters && distance < s.toDistanceMeters)
  assert.ok(section && d.getWhiteCenterLineProgress(distance, section) >= section.dashLengthMeters, '白破線の間隔がずれています')
}
for (const distance of [2350, 2370, 2400, 2417.9]) {
  assert.equal(d.getRoadSegmentStyle(distance), 'unmarked')
  assert.equal(d.hasOrangeCenterLineAt(distance), false, '中央線のない区間に橙色線があります')
}
assert.equal(d.hasOrangeCenterLineAt(2418), true, '橙色実線への切替')
assert.equal(samples[0], 0)
assert.equal(samples.at(-1), points.length - 1)
assert.ok(samples.length < points.length / 3, '描画断面の削減が不足しています')
const edge = (index, side) => {
  const p = points[index], n = d.getRoadCorridorNormal(points, index)
  const half = d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
  return [p.x + n.x * half * side, p.y + d.getRoadCrossfallHeight(half * side, p.distanceMeters), p.z + n.z * half * side]
}
let maxError = 0, maxSpan = 0
for (let j = 0; j < samples.length - 1; j += 1) {
  const a = samples[j], b = samples[j + 1]
  assert.ok(b > a)
  const span = points[b].distanceMeters - points[a].distanceMeters
  maxSpan = Math.max(maxSpan, span)
  assert.ok(span <= d.ROAD_MESH_MAX_SPAN_METERS + 1e-8)
  const style = d.getRoadSegmentStyle((points[a].distanceMeters + points[b].distanceMeters) / 2)
  for (let i = a; i < b; i += 1) {
    const originalStyle = d.getRoadSegmentStyle((points[i].distanceMeters + points[i + 1].distanceMeters) / 2)
    assert.equal(originalStyle, style, '塗装の境界を飛ばしています')
    const t = (points[i].distanceMeters - points[a].distanceMeters) / span
    const centerError = Math.abs(points[i].y - (points[a].y * (1 - t) + points[b].y * t))
    assert.ok(centerError <= d.ROAD_MESH_MAX_ERROR_METERS + 1e-8, '道路中心高の描画誤差が上限を超えています')
    for (const side of [-1, 1]) {
      const start = edge(a, side), end = edge(b, side), actual = edge(i, side)
      const error = Math.hypot(...actual.map((v, axis) => v - (start[axis] * (1 - t) + end[axis] * t)))
      maxError = Math.max(maxError, error)
      assert.ok(error <= d.ROAD_MESH_MAX_ERROR_METERS + 1e-8, '道路端の描画誤差が上限を超えています')
    }
  }
}
console.log(`道路描画断面検証成功: ${points.length}→${samples.length} / 最大間隔 ${maxSpan.toFixed(3)}m / 道路端誤差 ${(maxError * 1000).toFixed(3)}mm / 塗装境界保持`)
