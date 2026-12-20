import assert from 'node:assert/strict'
import RAPIER from '../nihondaira-world/node_modules/@dimforge/rapier3d-compat/rapier.mjs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './plateauJunction'
      export * from './plateauJunctionData'
      export { PLATEAU_ROAD_AREAS } from './plateauRoadAreaData'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { hasGuardrailAt, hasGuardrailCollisionAt, hasVirtualGuardrailAt, isWeatheredGuardrailAt } from './roadFixtures'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { isNearMappedRoadArea } from './mappedRoadArea'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const { from, to, side } = d.JUNCTION_GAP
assert.equal(side, -1)
for (let station = from + 0.5; station < to; station++) {
  const observed = d.isWeatheredGuardrailAt(station, side)
  assert.equal(d.hasGuardrailAt(station, side), observed)
  assert.equal(d.hasGuardrailCollisionAt(station, side), observed)
  assert.equal(d.hasVirtualGuardrailAt(station, side), false)
}
assert.ok(d.hasGuardrailAt(from - 1, side) && d.hasGuardrailAt(to + 1, side))
assert.ok(d.hasGuardrailAt((from + to) / 2, -side))
const geometry = d.createJunctionGeometry(points, index)
const p = geometry.getAttribute('position'), indices = geometry.getIndex().array
assert.ok(p.count > 500 && indices.length > 1500)
for (let i = 0; i < p.count; i++) {
  const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
  assert.ok([x, y, z].every(Number.isFinite))
  assert.ok(d.isNearMappedRoadArea(x, z, 0.2), `公開道路面から外れています ${x},${z}`)
  assert.ok(Math.abs(y - d.getJunctionSurfaceHeight(x, z, points, index)) < 0.002)
}
for (let i = 0; i < indices.length; i += 3) {
  const a = indices[i], b = indices[i + 1], c = indices[i + 2]
  const distance = (u, v) => Math.hypot(p.getX(u) - p.getX(v), p.getZ(u) - p.getZ(v))
  assert.ok(Math.max(distance(a, b), distance(b, c), distance(c, a)) <= 1.251)
}
const barriers = d.createJunctionBarrierSegments(points, index)
assert.ok(barriers.length > 100)
for (const segment of barriers) {
  assert.ok(segment.length > 0 && segment.length <= 1.001)
  assert.ok(segment.position.every(Number.isFinite) && Number.isFinite(segment.angle))
}
// 進入路の奥まで境界が回り込み、本線だけを塞いでいないことを確認する。
assert.ok(barriers.some(s => s.position[0] > 860))
assert.ok(barriers.some(s => s.position[2] < 290))
const sourceIds = ['tran_5b603f3a-b2eb-4066-acb0-74ca4cefb3f5:0', 'tran_71f1503f-ffae-4bed-b878-6637e377b957:0']
assert.ok(sourceIds.every(id => d.PLATEAU_ROAD_AREAS.some(a => a.id === id)))
// 実際のRapier三角形衝突面へ垂直に照射して描画面との一致を検査する。
await RAPIER.init()
const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(p.array), new Uint32Array(indices)))
world.step()
let hits = 0
for (let i = 0; i < indices.length; i += 51) {
  const ids = [indices[i], indices[i + 1], indices[i + 2]]
  if (ids.some(v => v === undefined)) continue
  const x = ids.reduce((sum, v) => sum + p.getX(v), 0) / 3
  const y = ids.reduce((sum, v) => sum + p.getY(v), 0) / 3
  const z = ids.reduce((sum, v) => sum + p.getZ(v), 0) / 3
  const hit = world.castRay(new RAPIER.Ray({ x, y: y + 10, z }, { x: 0, y: -1, z: 0 }), 20, true)
  assert.ok(hit && Math.abs(hit.timeOfImpact - 10) < 0.01, '進入部の描画面と衝突面が一致しません')
  hits++
}
assert.ok(hits > 100)
world.free()
geometry.dispose()
console.log(`進入部検証成功: ${p.count}頂点 / ${indices.length / 3}三角形 / 外周衝突${barriers.length}区間`)
