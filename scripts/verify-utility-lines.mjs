import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './utilityLines'
      export * from './utilityAppearance'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export * from './routeSpatialIndex'
      export { getTerrainHeight } from './terrainHeight'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = data.ROAD_RENDER_POINTS, index = data.createRouteSegmentIndex(points)
const ground = (x, z) => data.getTerrainHeight(x, z, points, index).height
const { poles, spans } = data.createUtilityLayout(points, ground)
assert.equal(poles.length, spans.length + 1)
assert.ok(spans.length > 30)
const remoteGroundQueries = { count: 0 }
const remoteLayout = data.createUtilityLayout(points, (x, z) => {
  remoteGroundQueries.count++
  return ground(x, z)
}, [6350, 6650])
assert.deepEqual(remoteLayout, { poles: [], spans: [] }, '遠方の表示窓で電柱を作らないでください')
assert.equal(remoteGroundQueries.count, 0, '遠方の表示窓で電線の地形照合をしないでください')
const windowRange = [2850, 3150]
const windowLayout = data.createUtilityLayout(points, ground, windowRange)
const poleMargin = (poles[poles.length - 1].distance - poles[0].distance) / 45 + 6
assert.ok(windowLayout.poles.length > 0 && windowLayout.poles.length < poles.length, '近距離窓だけの電柱を選んでください')
assert.ok(windowLayout.poles.every(pole => pole.distance >= windowRange[0] - poleMargin && pole.distance <= windowRange[1] + poleMargin),
  '表示窓の外へ電柱を配置しないでください')
assert.deepEqual(windowLayout.poles, poles.filter(pole =>
  pole.distance >= windowRange[0] - poleMargin && pole.distance <= windowRange[1] + poleMargin),
'表示窓内の電柱座標を全線形から維持してください')
for (const pole of poles) {
  const [x, y, z] = pole.base
  assert.ok(pole.height >= data.UTILITY_POLE_HEIGHT, '電柱が基準高さより低くなっています')
  assert.ok(Math.abs(pole.leftTop[1] - (y + pole.height - 0.1)) < 1e-8, '電柱と電線の高さが一致しません')
  assert.ok(Math.abs(ground(x, z) - y - 0.3) < 1e-6, '電柱の根元が接地していません')
  assert.ok(Math.abs(Math.hypot(pole.leftTop[0] - pole.rightTop[0], pole.leftTop[2] - pole.rightTop[2]) - 1.4) < 1e-6)
  assert.equal(data.isTreeClearOfUtilityLines(x, y, z, 2, { poles, spans }), false, '電柱と樹木が重なっています')
}
assert.equal(data.isTreeClearOfUtilityLines(1e6, 0, 1e6, 2, { poles, spans }), true)
const wireMidpoint = data.getUtilityWirePoint(spans[0], 'leftTop', 0.5)
assert.equal(data.isTreeClearOfUtilityLines(wireMidpoint[0], wireMidpoint[1] - 10, wireMidpoint[2], 1,
  { poles, spans }, 1, 1), true)
assert.equal(data.isTreeClearOfUtilityLines(wireMidpoint[0], wireMidpoint[1] - 10, wireMidpoint[2], 1,
  { poles, spans }, 1, 3), false, '樹高補正後の電線との重なりを検出してください')
let shortest = Infinity, longest = 0, minimumClearance = Infinity
for (const span of spans) {
  const length = Math.hypot(span.to.base[0] - span.from.base[0], span.to.base[2] - span.from.base[2])
  shortest = Math.min(shortest, length)
  longest = Math.max(longest, length)
  assert.ok(span.sag > 0 && span.sag <= 1.25)
  for (const side of ['leftTop', 'rightTop']) {
    const start = data.getUtilityWirePoint(span, side, 0), end = data.getUtilityWirePoint(span, side, 1)
    assert.deepEqual(start, span.from[side])
    assert.ok(end.every((value, i) => Math.abs(value - span.to[side][i]) < 1e-8))
    const midpoint = data.getUtilityWirePoint(span, side, 0.5)
    assert.ok(Math.abs((start[1] + end[1]) / 2 - midpoint[1] - span.sag) < 1e-8)
    for (let i = 0; i <= 8; i += 1) {
      const [x, y, z] = data.getUtilityWirePoint(span, side, i / 8)
      minimumClearance = Math.min(minimumClearance, y - ground(x, z))
    }
  }
}
assert.ok(shortest > 25 && longest < 65, `電柱間隔が範囲外です ${shortest}〜${longest}m`)
assert.ok(minimumClearance > 5, `架空線が地形に接近しすぎています ${minimumClearance}m`)
const geometry = data.createUtilityWireGeometry(spans)
const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal')
assert.ok([...positions.array, ...normals.array].every(Number.isFinite))
assert.equal(positions.count, spans.length * 2 * (data.UTILITY_WIRE_SEGMENTS + 1) * 5)
assert.equal(geometry.index.count / 3, spans.length * 2 * data.UTILITY_WIRE_SEGMENTS * 5 * 2)
let vertex = 0
for (const span of spans) for (const side of ['leftTop', 'rightTop']) {
  for (let segment = 0; segment <= data.UTILITY_WIRE_SEGMENTS; segment += 1) {
    const center = data.getUtilityWirePoint(span, side, segment / data.UTILITY_WIRE_SEGMENTS)
    for (let ring = 0; ring < 5; ring += 1, vertex += 1) {
      const radial = [positions.getX(vertex) - center[0], positions.getY(vertex) - center[1], positions.getZ(vertex) - center[2]]
      const radius = Math.hypot(...radial)
      const dot = radial[0] * normals.getX(vertex) + radial[1] * normals.getY(vertex) + radial[2] * normals.getZ(vertex)
      assert.ok(Math.abs(radius - data.UTILITY_WIRE_RADIUS) < 1e-4 && dot / radius > 0.75, '架空線の面向きが不正です')
    }
  }
}
geometry.dispose()
const poleGeometry = data.createUtilityPoleGeometry()
const armGeometry = data.createUtilityCrossarmGeometry()
const insulatorGeometry = data.createUtilityInsulatorGeometry()
for (const shape of [poleGeometry, armGeometry, insulatorGeometry]) {
  const p = shape.getAttribute('position'), n = shape.getAttribute('normal')
  assert.equal(p.count, n.count)
  assert.ok([...p.array, ...n.array].every(Number.isFinite), '電柱部品の座標または法線が不正です')
  shape.computeBoundingBox()
}
assert.ok(Math.abs(poleGeometry.boundingBox.max.y - poleGeometry.boundingBox.min.y - data.UTILITY_POLE_HEIGHT) < 1e-5)
assert.ok(Math.abs(armGeometry.boundingBox.max.x - armGeometry.boundingBox.min.x - 1.65) < 1e-5)
assert.ok(armGeometry.boundingBox.min.y < -0.68, '腕金の支えがありません')
assert.ok(Math.abs(insulatorGeometry.boundingBox.max.y - insulatorGeometry.boundingBox.min.y - 0.32) < 1e-5)
const profile = insulatorGeometry.parameters.points
let skirts = 0
for (let i = 1; i < profile.length - 1; i++) {
  if (profile[i].x > 0.08 && profile[i].x > profile[i - 1].x && profile[i].x >= profile[i + 1].x) skirts++
}
assert.equal(skirts, 3, '碍子の傘が不足しています')
const pixels = data.createUtilityPolePixels()
assert.deepEqual(pixels, data.createUtilityPolePixels())
const width = data.UTILITY_POLE_TEXTURE_WIDTH, height = data.UTILITY_POLE_TEXTURE_HEIGHT
const mean = (row) => Array.from({ length: width }, (_, x) => pixels[(row * width + x) * 4])
  .reduce((a, b) => a + b, 0) / width
assert.ok(mean(0) < mean(Math.floor(height / 2)) - 15, '電柱の地際の湿りがありません')
for (const shape of [poleGeometry, armGeometry, insulatorGeometry]) shape.dispose()
console.log(`架空線検証成功: ${poles.length}本 / 間隔${shortest.toFixed(1)}〜${longest.toFixed(1)}m / 地表余裕最小${minimumClearance.toFixed(2)}m`)
