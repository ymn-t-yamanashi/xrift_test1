import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './pavementNumberGeometry'; export * from './pavementNumberWear'; export * from './roadMesh';
    export * from './roadMeshSampling'; export { ROAD_RENDER_POINTS } from './roadGeometry';
    export { OBSERVED_PAVEMENT_NUMBER_MARKINGS } from './roadFixtures';
    export { getRoadSurfaceWidthAtDistance } from './constants'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const westSpeedMark = m.OBSERVED_PAVEMENT_NUMBER_MARKINGS.filter(p => p.distanceMeters >= 3480 && p.distanceMeters <= 3540)
assert.equal(westSpeedMark.length, 1, '3.5km付近の速度表示が重複しています')
assert.equal(westSpeedMark[0].text, '40')
assert.ok(westSpeedMark[0].distanceMeters >= 3522 && westSpeedMark[0].distanceMeters <= 3528,
  '県オルソの橙色表示から位置が離れています')
const northSpeedMark = m.OBSERVED_PAVEMENT_NUMBER_MARKINGS.filter(p => p.distanceMeters >= 4390 && p.distanceMeters <= 4420)
assert.equal(northSpeedMark.length, 1, '4.4km付近の速度表示が重複しています')
assert.equal(northSpeedMark[0].text, '40')
assert.equal(northSpeedMark[0].side, -1)
assert.ok(northSpeedMark[0].distanceMeters >= 4406.4 && northSpeedMark[0].distanceMeters <= 4409,
  '4.4km付近の県オルソの橙色表示から位置が離れています')
const summitSpeedMark = m.OBSERVED_PAVEMENT_NUMBER_MARKINGS.filter(p => p.distanceMeters >= 6300 && p.distanceMeters <= 6350)
assert.equal(summitSpeedMark.length, 1, '6.3km付近の速度表示が重複しています')
assert.equal(summitSpeedMark[0].text, '40')
assert.equal(summitSpeedMark[0].side, -1)
assert.ok(summitSpeedMark[0].distanceMeters >= 6334.6 && summitSpeedMark[0].distanceMeters <= 6339,
  '6.3km付近の県オルソの橙色表示から位置が離れています')
const road = m.createRoadGeometry(m.ROAD_RENDER_POINTS, m.getRoadMeshSampleIndices(m.ROAD_RENDER_POINTS))
const p = road.getAttribute('position'), uv = road.getAttribute('uv'), index = road.getIndex()
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
let maxError = 0, checked = 0
for (const marking of m.OBSERVED_PAVEMENT_NUMBER_MARKINGS) {
  const start = marking.distanceMeters - marking.lengthMeters / 2
  const qAt = id => {
    const s = uv.getY(id) * 12
    const lateral = (0.5 - uv.getX(id)) * m.getRoadSurfaceWidthAtDistance(s)
    return [(lateral - marking.lateralOffsetMeters * marking.side) / marking.widthMeters + 0.5, (s - start) / marking.lengthMeters]
  }
  const triangles = []
  const asphalt = road.groups[0]
  for (let i = asphalt.start; i < asphalt.start + asphalt.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const q = ids.map(qAt)
    if (Math.max(...q.map(v => v[1])) < 0 || Math.min(...q.map(v => v[1])) > 1) continue
    if (Math.max(...q.map(v => v[0])) < 0 || Math.min(...q.map(v => v[0])) > 1) continue
    triangles.push({ ids, q })
  }
  const geometry = m.createPavementNumberGeometry(road, marking)
  const gp = geometry.getAttribute('position'), gu = geometry.getAttribute('uv'), gn = geometry.getAttribute('normal')
  assert.ok(gp.count > 6 && gp.count % 3 === 0)
  let area = 0
  for (let i = 0; i < gp.count; i += 3) {
    const tri = [0, 1, 2].map(j => [gu.getX(i + j), gu.getY(i + j)])
    area += Math.abs(cross(...tri)) / 2
  }
  assert.ok(Math.abs(area - 1) < 0.003, `塗装面積 ${marking.distanceMeters}: ${area}`)
  for (let i = 0; i < gp.count; i++) {
    const u = gu.getX(i), v = gu.getY(i)
    assert.ok(u >= -1e-6 && u <= 1 + 1e-6 && v >= -1e-6 && v <= 1 + 1e-6)
    const q = marking.side === -1 ? [u, v] : [1 - u, 1 - v]
    let error = Infinity
    for (const { ids, q: t } of triangles) {
      const d = cross(...t)
      if (Math.abs(d) < 1e-12) continue
      const a = cross(q, t[1], t[2]) / d, b = cross(t[0], q, t[2]) / d, c = 1 - a - b
      if (Math.min(a, b, c) < -0.0001) continue
      const xyz = ['getX', 'getY', 'getZ'].map(get => p[get](ids[0]) * a + p[get](ids[1]) * b + p[get](ids[2]) * c)
      error = Math.min(error, Math.hypot(xyz[0] - gp.getX(i), xyz[1] - gp.getY(i), xyz[2] - gp.getZ(i)))
    }
    assert.ok(Number.isFinite(gn.getY(i)) && gn.getY(i) > 0)
    maxError = Math.max(maxError, error); checked++
  }
  geometry.dispose()
}
assert.ok(maxError < 0.0005, `路面との位置差 ${maxError}m`)
const size = 96, mask = new Uint8ClampedArray(size * size * 4)
for (let y = 12; y < 84; y++) for (let x = 12; x < 84; x++) {
  mask.set([230, 225, 210, 255], (y * size + x) * 4)
}
const worn = mask.slice(), other = mask.slice()
m.applyPavementNumberWear(worn, size, size, 4050)
m.applyPavementNumberWear(other, size, size, 4051)
const repeat = mask.slice()
m.applyPavementNumberWear(repeat, size, size, 4050)
assert.deepEqual(worn, repeat)
assert.notDeepEqual(worn, other)
let edgeLoss = 0, edgeCount = 0, centerLoss = 0, centerCount = 0
for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
  const i = (y * size + x) * 4
  assert.equal(worn[i], mask[i])
  if (!mask[i + 3]) { assert.equal(worn[i + 3], 0); continue }
  const edge = x < 15 || x >= 81 || y < 15 || y >= 81
  if (edge) { edgeCount++; edgeLoss += 255 - worn[i + 3] }
  else { centerCount++; centerLoss += 255 - worn[i + 3] }
}
assert.ok(edgeLoss / edgeCount > centerLoss / centerCount && centerLoss > 0, '塗装の摩耗分布が不正です')
road.dispose()
console.log(`路面数字の接合検証成功: ${checked}点 / 最大差 ${maxError.toFixed(7)}m`)
