import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadRepairs'; export * from './roadMesh'; export * from './roadMeshSampling';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export { getRoadWidthAtDistance, getRoadSurfaceWidthAtDistance } from './constants'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const faces = d.createRoadRepairFaces()
assert.deepEqual(faces, d.createRoadRepairFaces())
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const area = p => p.slice(1, -1).reduce((sum, a, i) => sum + cross(p[0], a, p[i + 2]) / 2, 0)
assert.ok(faces.length > 100 && faces.length < 500)
const fills = faces.filter(f => f.outline.length === 8)
const seams = faces.filter(f => f.roughnessScale === 0.76)
assert.ok(fills.length >= 10 && seams.length === fills.length * 8)
let widestSeam = 0
for (const f of seams) {
  assert.equal(f.outline.length, 4)
  const [a, b, c, d] = f.outline
  const edgeLength = Math.hypot(b[0] - a[0], b[1] - a[1])
  const widths = [cross(a, b, c) / edgeLength, cross(a, b, d) / edgeLength]
  assert.ok(widths.every(w => w >= 0.0179 && w <= 0.0301), '補修目地の幅が範囲外です')
  widestSeam = Math.max(widestSeam, ...widths)
}
const proportions = fills.map(f => (f.bounds[2] - f.bounds[0]) / (f.bounds[3] - f.bounds[1]))
assert.ok(proportions.some(v => v > 1.2) && proportions.some(v => v < 0.75), '補修形状の向きに変化がありません')
const patchSurfaces = faces.filter(f => f.roughnessScale !== 1.08)
const intersectionArea = (a, b) => {
  if (a.bounds[0] > b.bounds[2] || a.bounds[2] < b.bounds[0]
    || a.bounds[1] > b.bounds[3] || a.bounds[3] < b.bounds[1]) return 0
  let polygon = a.outline
  for (let i = 0; i < b.outline.length && polygon.length; i++) {
    const start = b.outline[i], end = b.outline[(i + 1) % b.outline.length], clipped = []
    for (let j = 0; j < polygon.length; j++) {
      const cur = polygon[j], prev = polygon[(j + polygon.length - 1) % polygon.length]
      const dc = cross(start, end, cur), dp = cross(start, end, prev)
      if ((dc >= 0) !== (dp >= 0)) {
        const t = dp / (dp - dc)
        clipped.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t])
      }
      if (dc >= 0) clipped.push(cur)
    }
    polygon = clipped
  }
  return polygon.length < 3 ? 0 : Math.abs(area(polygon))
}
for (let i = 0; i < patchSurfaces.length; i++) {
  for (const other of patchSurfaces.slice(i + 1)) {
    assert.ok(intersectionArea(patchSurfaces[i], other) < 1e-7, '補修材と目地が重なっています')
  }
}
for (const f of faces) {
  assert.ok(f.tone > 0.65 && f.tone < 0.95 && area(f.outline) > 0)
  assert.ok(f.bounds[0] > 0 && f.bounds[2] < 8 && f.bounds[1] >= 2315 && f.bounds[3] < 6260)
  for (let i = 0; i < f.outline.length; i++) {
    const p = f.outline, n = p.length
    assert.ok(cross(p[i], p[(i + 1) % n], p[(i + 2) % n]) >= -1e-8, '補修輪郭が凸ではありません')
    const [x, s] = p[i]
    const lateral = Math.abs((0.5 - x / 8) * d.getRoadSurfaceWidthAtDistance(s))
    assert.ok(lateral > 0.15 && lateral < d.getRoadWidthAtDistance(s) / 2 - 0.27, '補修が区画線に重なります')
  }
}
const samples = d.getRoadMeshSampleIndices(d.ROAD_RENDER_POINTS)
const road = d.createRoadGeometry(d.ROAD_RENDER_POINTS, samples)
const repair = d.createRoadRepairGeometry(road, faces)
const p = repair.getAttribute('position'), uv = repair.getAttribute('uv'), col = repair.getAttribute('color')
assert.ok(p.count > 100 && p.count % 3 === 0 && uv.count === p.count && col.count === p.count)
const rp = road.getAttribute('position'), ru = road.getAttribute('uv'), ri = road.getIndex()
const bins = new Map()
const group = road.groups[0]
for (let i = group.start; i < group.start + group.count; i += 3) {
  const ids = [ri.getX(i), ri.getX(i + 1), ri.getX(i + 2)]
  const q = ids.map(k => [ru.getX(k) * 8, ru.getY(k) * 12])
  const lo = Math.floor(Math.min(...q.map(v => v[1])) / 5), hi = Math.floor(Math.max(...q.map(v => v[1])) / 5)
  for (let b = lo; b <= hi; b++) {
    if (!bins.has(b)) bins.set(b, [])
    bins.get(b).push({ ids, q })
  }
}
let repairArea = 0, maxError = 0
for (let i = 0; i < p.count; i += 3) {
  const q = [0, 1, 2].map(j => [uv.getX(i + j) * 8, uv.getY(i + j) * 12])
  repairArea += Math.abs(cross(...q)) / 2
}
for (let i = 0; i < p.count; i++) {
  const q = [uv.getX(i) * 8, uv.getY(i) * 12]
  assert.ok(faces.some(f => f.outline.every((a, j) => cross(a, f.outline[(j + 1) % f.outline.length], q) >= -0.0005)))
  let error = Infinity
  for (const { ids, q: t } of bins.get(Math.floor(q[1] / 5)) ?? []) {
    const denominator = cross(...t)
    if (Math.abs(denominator) < 1e-9) continue
    const a = cross(q, t[1], t[2]) / denominator, b = cross(t[0], q, t[2]) / denominator, c = 1 - a - b
    if (Math.min(a, b, c) < -0.002) continue
    const xyz = ['getX', 'getY', 'getZ'].map(get => rp[get](ids[0]) * a + rp[get](ids[1]) * b + rp[get](ids[2]) * c)
    error = Math.min(error, Math.hypot(xyz[0] - p.getX(i), xyz[1] - p.getY(i), xyz[2] - p.getZ(i)))
  }
  maxError = Math.max(maxError, error)
}
assert.ok(maxError < 0.003, `道路面との誤差 ${maxError}m`)
const expectedArea = faces.reduce((sum, f) => sum + area(f.outline), 0)
assert.ok(Math.abs(repairArea / expectedArea - 1) < 0.015, `補修面積 ${repairArea} / ${expectedArea}`)
road.dispose(); repair.dispose()
console.log(`路面補修検証成功: ${fills.length}箇所 / 目地幅最大 ${widestSeam.toFixed(3)}m / ${p.count / 3}三角形 / 面誤差 ${maxError.toFixed(5)}m`)
