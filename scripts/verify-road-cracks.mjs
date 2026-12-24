import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadRepairs'; export * from './roadMesh'; export * from './roadMeshSampling';
    export * from './constants'; export { ROAD_RENDER_POINTS } from './roadGeometry'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const repairs = m.createRoadRepairFaces()
const cracks = m.createRoadCrackFaces(repairs)
// 亀甲状の目地は共有辺の両側に分かれ、外周を閉じない。
const fatigue = m.createRoadFatigueCrackFaces()
assert.deepEqual(fatigue, m.createRoadFatigueCrackFaces())
assert.ok(fatigue.length >= 5 && fatigue.length <= 10, '亀甲状ひびの分布')
assert.equal(m.createRoadFatigueCrackFaces([[0, 0, 8, 7000]]).length, 0, '既存損傷との重複を避ける')
for (const cluster of fatigue) {
  const sharedEdges = new Map()
  for (const f of cluster) {
    const [a, b] = f.outline
    const key = [a.join(','), b.join(',')].sort().join('|')
    sharedEdges.set(key, (sharedEdges.get(key) ?? 0) + 1)
    assert.ok(f.tone >= 0.55 && f.tone < 0.66)
  }
  assert.ok([...sharedEdges.values()].every(count => count === 2), '共有目地の接続')
  assert.ok(sharedEdges.size >= 12, '亀甲状ひびの枝数')
}
// 実際の合成結果にも両側の目地が残っていることを確認する。
const edges = new Map()
for (const f of cracks) {
  const key = f.outline.slice(0, 2).map(p => p.join(',')).sort().join('|')
  edges.set(key, (edges.get(key) ?? 0) + 1)
}
assert.ok([...edges.values()].filter(count => count === 2).length >= 100, '合成後の亀甲状ひびが不足しています')
assert.deepEqual(cracks, m.createRoadCrackFaces(repairs))
assert.deepEqual(m.createRoadSurfaceDamageFaces(), [...repairs, ...cracks])
assert.ok(cracks.length > 400 && cracks.length < 1800)
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
const area = p => Math.abs(p.slice(1, -1).reduce((sum, a, i) => sum + cross(p[0], a, p[i + 2]) / 2, 0))
const overlap = (a, b) => {
  if (a.bounds[0] > b.bounds[2] || a.bounds[2] < b.bounds[0]
    || a.bounds[1] > b.bounds[3] || a.bounds[3] < b.bounds[1]) return 0
  let poly = a.outline
  for (let i = 0; i < b.outline.length && poly.length; i++) {
    const start = b.outline[i], end = b.outline[(i + 1) % b.outline.length], clipped = []
    for (let j = 0; j < poly.length; j++) {
      const cur = poly[j], prev = poly[(j + poly.length - 1) % poly.length]
      const dc = cross(start, end, cur), dp = cross(start, end, prev)
      if ((dc >= 0) !== (dp >= 0)) {
        const t = dp / (dp - dc)
        clipped.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t])
      }
      if (dc >= 0) clipped.push(cur)
    }
    poly = clipped
  }
  return poly.length < 3 ? 0 : area(poly)
}
for (const f of cracks) {
  assert.ok(f.tone > 0.5 && f.tone < 0.72 && area(f.outline) > 0)
  for (let i = 0; i < f.outline.length; i++) {
    const p = f.outline, n = p.length, [x, s] = p[i]
    assert.ok(cross(p[i], p[(i + 1) % n], p[(i + 2) % n]) >= -1e-9, 'ひび面が凸ではありません')
    const lateral = Math.abs((0.5 - x / 8) * m.getRoadSurfaceWidthAtDistance(s))
    assert.ok(lateral > 0.25 && lateral < m.getRoadWidthAtDistance(s) / 2 - 0.25, '区画線に近すぎます')
  }
}
for (let i = 0; i < cracks.length; i++) {
  for (const other of [...repairs, ...cracks.slice(i + 1)]) {
    assert.ok(overlap(cracks[i], other) < 1e-7, 'ひび面が重なっています')
  }
}
const road = m.createRoadGeometry(m.ROAD_RENDER_POINTS, m.getRoadMeshSampleIndices(m.ROAD_RENDER_POINTS))
const geometry = m.createRoadRepairGeometry(road, cracks)
const uv = geometry.getAttribute('uv')
let renderedArea = 0
for (let i = 0; i < uv.count; i += 3) {
  const points = [0, 1, 2].map(j => [uv.getX(i + j) * 8, uv.getY(i + j) * 12])
  renderedArea += area(points)
}
const expected = cracks.reduce((sum, f) => sum + area(f.outline), 0)
assert.ok(Math.abs(renderedArea / expected - 1) < 0.015, `ひび面積 ${renderedArea} / ${expected}`)
const samples = []
const position = geometry.getAttribute('position')
for (let i = 0; i < uv.count; i += Math.max(1, Math.floor(uv.count / 300))) {
  samples.push({ q: [uv.getX(i) * 8, uv.getY(i) * 12],
    p: [position.getX(i), position.getY(i), position.getZ(i)] })
}
const bins = new Map(samples.map(({ q }) => [Math.floor(q[1] / 5), []]))
const rp = road.getAttribute('position'), ru = road.getAttribute('uv'), ri = road.getIndex()
const asphalt = road.groups[0]
for (let i = asphalt.start; i < asphalt.start + asphalt.count; i += 3) {
  const ids = [ri.getX(i), ri.getX(i + 1), ri.getX(i + 2)]
  const stations = ids.map(j => ru.getY(j) * 12)
  const first = Math.floor(Math.min(...stations) / 5), last = Math.floor(Math.max(...stations) / 5)
  for (let bin = first; bin <= last; bin++) {
    if (bins.has(bin)) bins.get(bin).push(ids)
  }
}
let maxError = 0
for (const { q, p } of samples) {
  let error = Infinity
  for (const ids of bins.get(Math.floor(q[1] / 5))) {
    const t = ids.map(j => [ru.getX(j) * 8, ru.getY(j) * 12]), denominator = cross(t[0], t[1], t[2])
    if (Math.abs(denominator) < 1e-9) continue
    const a = cross(q, t[1], t[2]) / denominator, b = cross(t[0], q, t[2]) / denominator, c = 1 - a - b
    if (Math.min(a, b, c) < -0.002) continue
    const expected = ['getX', 'getY', 'getZ'].map(get => rp[get](ids[0]) * a + rp[get](ids[1]) * b + rp[get](ids[2]) * c)
    error = Math.min(error, Math.hypot(...expected.map((v, j) => v - p[j])))
  }
  maxError = Math.max(maxError, error)
}
assert.ok(maxError < 0.003, `舗装面との位置差 ${maxError}m`)
console.log(`路面ひび検証成功: ${cracks.length}面 / 切出し${uv.count / 3}三角形 / 面積${renderedArea.toFixed(2)}m²（UV換算） / 位置差最大${maxError.toFixed(5)}m`)
road.dispose()
geometry.dispose()
