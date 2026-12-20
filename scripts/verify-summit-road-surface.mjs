import assert from 'node:assert/strict'
import RAPIER from '../nihondaira-world/node_modules/@dimforge/rapier3d-compat/rapier.mjs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadMesh'; export * from './roadMeshSampling'; export * from './roadGeometry';
    export * from './summitRoadSurface'; export * from './summitRoadRange'; export * from './routeSpatialIndex';
    export * from './junctionPedestrianFence'; export { OBSERVED_PARKWAY_CROSSWALK, OBSERVED_JUNCTION_PEDESTRIAN_FENCE } from './roadFixtures';
    export { getRoadSurfaceWidthAtDistance, getRoadWidthAtDistance } from './constants'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS.filter(p => p.distanceMeters >= 6625 && p.distanceMeters <= 6665)
const samples = d.getRoadMeshSampleIndices(points)
for (const s of [d.SUMMIT_ROAD_FROM, d.SUMMIT_ROAD_TO]) assert.ok(samples.some(i => Math.abs(points[i].distanceMeters - s) < 1e-7))
const geometry = d.createRoadGeometry(points, samples)
const pos = geometry.getAttribute('position'), idx = geometry.getIndex().array
const local = points, index = d.createRouteSegmentIndex(local)
const crossing = d.OBSERVED_PARKWAY_CROSSWALK, fence = d.OBSERVED_JUNCTION_PEDESTRIAN_FENCE
const runs = d.getJunctionPedestrianFenceRuns(points)
assert.ok(runs.length > 0)
const crosswalkSamples = []
for (let i = 0; i < crossing.stripeCount; i++) for (let j = 0; j <= 5; j++) for (let k = 0; k <= 70; k++) {
  const s = crossing.distanceMeters + (i - (crossing.stripeCount - 1) / 2) * crossing.stripeCenterSpacingMeters
    + (j / 5 - 0.5) * crossing.stripeWidthMeters
  const p = d.getRoadRenderPointAtDistance(s, points), offset = (k / 70 - 0.5) * d.getRoadWidthAtDistance(crossing.distanceMeters)
  crosswalkSamples.push([p.x - Math.cos(p.heading) * offset, p.z + Math.sin(p.heading) * offset])
}
for (const run of runs) {
  for (let i = 1; i < run.length; i++) {
    const a = run[i - 1], b = run[i]
    assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1]) <= fence.postSpacingMeters + 1e-8)
    for (let step = 0; step <= 20; step++) {
      const x = a[0] + (b[0] - a[0]) * step / 20, z = a[1] + (b[1] - a[1]) * step / 20
      assert.ok(crosswalkSamples.every(p => Math.hypot(x - p[0], z - p[1]) >= 0.59), '柵が横断歩道に接近しすぎています')
    }
  }
}

// 三角形の平面積と交差面積を調べ、折返しの重複を検出する。
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const area = p => Math.abs(p.reduce((sum, a, i) => {
  const b = p[(i + 1) % p.length], o = p[0]
  return sum + cross(o, a, b)
}, 0)) / 2
const overlap = (subject, clip) => {
  let result = subject
  const sign = Math.sign(cross(...clip))
  for (let i = 0; i < 3 && result.length; i++) {
    const a = clip[i], b = clip[(i + 1) % 3], input = result
    result = []
    let prev = input.at(-1), pv = sign * cross(a, b, prev)
    for (const curr of input) {
      const cv = sign * cross(a, b, curr)
      if ((cv >= 0) !== (pv >= 0)) {
        const t = pv / (pv - cv)
        result.push([prev[0] + t * (curr[0] - prev[0]), prev[1] + t * (curr[1] - prev[1])])
      }
      if (cv >= 0) result.push(curr)
      prev = curr; pv = cv
    }
  }
  return result.length >= 3 ? area(result) : 0
}
const cells = new Map(), triangles = []
let maxOverlap = 0, totalOverlap = 0
for (let i = 0; i < idx.length; i += 3) {
  const tri = [0, 1, 2].map(j => [pos.getX(idx[i + j]), pos.getZ(idx[i + j])])
  const signed = cross(...tri)
  if (Math.abs(signed) < 1e-9) continue
  assert.ok(signed < 0, '道路面が裏返っています')
  const xs = tri.map(p => p[0]), zs = tri.map(p => p[1]), keys = []
  for (let x = Math.floor(Math.min(...xs)); x <= Math.floor(Math.max(...xs)); x++)
    for (let z = Math.floor(Math.min(...zs)); z <= Math.floor(Math.max(...zs)); z++) keys.push(`${x}:${z}`)
  const seen = new Set()
  for (const key of keys) for (const other of cells.get(key) ?? []) {
    if (seen.has(other)) continue
    seen.add(other)
    const value = overlap(tri, triangles[other])
    maxOverlap = Math.max(maxOverlap, value); totalOverlap += value
  }
  const id = triangles.push(tri) - 1
  for (const key of keys) { const list = cells.get(key) ?? []; list.push(id); cells.set(key, list) }
}
assert.ok(maxOverlap < 0.002 && totalOverlap < 0.02, `道路面が重複しています ${maxOverlap} / ${totalOverlap}m²`)
for (const run of runs) for (let i = 1; i < run.length; i++) {
  const a = run[i - 1], b = run[i]
  for (let step = 0; step <= 20; step++) {
    const p = [a[0] + (b[0] - a[0]) * step / 20, a[1] + (b[1] - a[1]) * step / 20]
    assert.ok(!triangles.some(t => {
      const signs = t.map((v, j) => cross(v, t[(j + 1) % 3], p))
      return signs.every(s => s < -1e-8)
    }), '柵が舗装面に入り込んでいます')
  }
}

// 実際の衝突面に照射し、舗装面と両端の接続を照合する。
await RAPIER.init()
const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(pos.array), new Uint32Array(idx)))
world.step()
let maxHeightError = 0, hits = 0
for (let s = 6631; s < 6660; s += 0.5) {
  const p = d.getRoadRenderPointAtDistance(s, points), nx = -Math.cos(p.heading), nz = Math.sin(p.heading)
  for (const offset of [-2, 0, 2]) {
    const x = p.x + nx * offset, z = p.z + nz * offset
    const expected = d.getSummitRoadSurfaceSample(x, z, local, index, d.ROAD_SURFACE_Y_OFFSET_METERS).height
    const hit = world.castRay(new RAPIER.Ray({ x, y: expected + 5, z }, { x: 0, y: -1, z: 0 }), 10, true)
    assert.ok(hit, `衝突面がありません ${s}m`)
    maxHeightError = Math.max(maxHeightError, Math.abs(5 - hit.timeOfImpact)); hits++
  }
}
assert.ok(maxHeightError < 0.015, `衝突面の高さ差 ${maxHeightError}m`)
for (const s of [d.SUMMIT_ROAD_FROM, d.SUMMIT_ROAD_TO]) {
  const i = points.findIndex(p => Math.abs(p.distanceMeters - s) < 1e-7), p = points[i], n = d.getRoadCorridorNormal(points, i)
  for (const offset of [-3.8, -2, 0, 2, 3.8]) {
    const x = p.x + n.x * offset, z = p.z + n.z * offset
    const actual = d.getSummitRoadSurfaceSample(x, z, local, index, d.ROAD_SURFACE_Y_OFFSET_METERS).height
    const expected = p.y + d.ROAD_SURFACE_Y_OFFSET_METERS - Math.abs(offset) * 0.02
    assert.ok(Math.abs(actual - expected) < 0.001, '接合断面に段差があります')
  }
}
world.free(); geometry.dispose()
console.log(`山頂舗装面検証成功: 重複面積 ${totalOverlap.toFixed(6)}m² / 衝突${hits}点 / 最大高さ差 ${maxHeightError.toFixed(4)}m`)
