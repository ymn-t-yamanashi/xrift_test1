import assert from 'node:assert/strict'
import RAPIER from '../nihondaira-world/node_modules/@dimforge/rapier3d-compat/rapier.mjs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
  export * from './plateauJunction'
  export * from './plateauIntersectionData'
  export { ROAD_RENDER_POINTS } from './roadGeometry'
  export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
  export { getRoadSurfaceWidthAtDistance } from './constants'
  export { hasGuardrailAt, hasVirtualGuardrailAt } from './roadFixtures'
  export { isNearMappedRoadArea } from './mappedRoadArea'
  export { getRoadsideParkingHeight } from './roadsideParking'
` }, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const { from, to } = d.PLATEAU_INTERSECTION_GAP
for (const side of [-1, 1]) {
  for (let s = from + 0.1; s < to; s += 0.5) {
    assert.equal(d.hasGuardrailAt(s, side), false)
    assert.equal(d.hasVirtualGuardrailAt(s, side), false)
  }
}
const geometry = d.createJunctionGeometry(points, index, d.PLATEAU_INTERSECTION_RINGS, d.getIntersectionSurfaceHeight, d.getIntersectionTriangleSpan)
const p = geometry.getAttribute('position'), indices = geometry.getIndex().array
assert.ok(p.count > 100 && indices.length > 300)
let outside = 0
for (let i = 0; i < p.count; i++) {
  const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
  assert.ok([x, y, z].every(Number.isFinite))
  assert.ok(d.isNearMappedRoadArea(x, z, 0.2))
  assert.ok(Math.abs(y - d.getIntersectionSurfaceHeight(x, z, points, index)) < 0.003)
  const q = d.getNearestRouteProjection(x, z, points, index)
  if (q.nearestDistance > d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2 + 0.2) {
    assert.ok(y - d.getRoadsideParkingHeight(x, z, points, index) > 0.05, '交差部が地表に埋まっています')
  }
  if (q.nearestDistance > d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2 + 1) outside++
}
assert.ok(outside > 30, '本線外の交差部が不足しています')
let minimumClearance = Infinity, minimumBranchClearance = Infinity
for (const path of d.PLATEAU_INTERSECTION_BARRIERS) {
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i]
    for (let j = 0; j <= 5; j++) {
      const x = ax + (bx - ax) * j / 5, z = az + (bz - az) * j / 5
      const q = d.getNearestRouteProjection(x, z, points, index)
      minimumClearance = Math.min(minimumClearance, q.nearestDistance - d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2)
      assert.equal(d.isNearJunctionArea(x, z, 0, d.PLATEAU_INTERSECTION_RINGS), false)
      for (const ring of d.PLATEAU_INTERSECTION_RINGS) for (let k = 0; k < ring.length; k++) {
        const [cx, cz] = ring[k], [dx, dz] = ring[(k + 1) % ring.length]
        const t = Math.max(0, Math.min(1, ((x - cx) * (dx - cx) + (z - cz) * (dz - cz)) / ((dx - cx) ** 2 + (dz - cz) ** 2 || 1)))
        minimumBranchClearance = Math.min(minimumBranchClearance, Math.hypot(x - cx - t * (dx - cx), z - cz - t * (dz - cz)))
      }
    }
  }
}
assert.ok(minimumClearance >= 1.94, `本線からの仮想柵余裕 ${minimumClearance}`)
assert.ok(minimumBranchClearance >= 1.94, `交差部からの仮想柵余裕 ${minimumBranchClearance}`)
const barriers = d.createJunctionBarrierSegments(points, index, d.PLATEAU_INTERSECTION_BARRIERS)
assert.ok(barriers.length > 60 && barriers.every(b => b.length > 0 && b.length <= 1.001 && b.position.every(Number.isFinite)))
await RAPIER.init()
const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(p.array), new Uint32Array(indices)))
world.step()
let hits = 0, minimumGroundClearance = Infinity
for (let i = 0; i < indices.length; i += 30) {
  const ids = [indices[i], indices[i + 1], indices[i + 2]]
  if (ids.some(v => v === undefined)) continue
  const x = ids.reduce((s, v) => s + p.getX(v), 0) / 3
  const y = ids.reduce((s, v) => s + p.getY(v), 0) / 3
  const z = ids.reduce((s, v) => s + p.getZ(v), 0) / 3
  const q = d.getNearestRouteProjection(x, z, points, index)
  if (q.nearestDistance > d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2 + 0.3) {
    minimumGroundClearance = Math.min(minimumGroundClearance, y - d.getRoadsideParkingHeight(x, z, points, index))
  }
  const hit = world.castRay(new RAPIER.Ray({ x, y: y + 10, z }, { x: 0, y: -1, z: 0 }), 20, true)
  assert.ok(hit && Math.abs(hit.timeOfImpact - 10) < 0.01)
  hits++
}
assert.ok(hits > 50)
assert.ok(minimumGroundClearance > 0.005, `交差部の地表余裕 ${minimumGroundClearance}`)
world.free()
geometry.dispose()
console.log(`公開交差部検証成功: ${p.count}頂点 / 衝突${hits}点 / 本線からの仮想柵余裕最小${minimumClearance.toFixed(2)}m`)
