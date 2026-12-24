import assert from 'node:assert/strict'
import RAPIER from '../nihondaira-world/node_modules/@dimforge/rapier3d-compat/rapier.mjs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
  export * from './plateauJunction'
  export * from './plateauUpperJunctionData'
  export { ROAD_RENDER_POINTS } from './roadGeometry'
  export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
  export { getRoadSurfaceWidthAtDistance } from './constants'
  export { hasGuardrailAt, hasVirtualGuardrailAt } from './roadFixtures'
  export { isNearMappedRoadArea } from './mappedRoadArea'
  export { getRoadsideParkingHeight } from './roadsideParking'
  export { getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'
  export { getRoadCrossfallHeight } from './roadCrossfall'
  export { ROAD_SURFACE_Y_OFFSET_METERS } from './roadMesh'
  export { getTerrainHeight } from './terrainHeight'
  export { getTerrainPlacementHeight } from './terrainPlacement'
` }, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
for (const side of [-1, 1]) for (let s = d.UPPER_JUNCTION_GAP.from + 0.1; s < d.UPPER_JUNCTION_GAP.to; s += 0.5) {
  assert.equal(d.hasGuardrailAt(s, side), false)
  assert.equal(d.hasVirtualGuardrailAt(s, side), false)
}
const geometry = d.createJunctionGeometry(points, index, d.UPPER_JUNCTION_RINGS, d.getUpperJunctionSurfaceHeight, d.UPPER_JUNCTION_TRIANGLE_SPAN_METERS, true)
const p = geometry.getAttribute('position'), indices = geometry.getIndex().array
assert.ok(p.count > 100 && indices.length > 300)
const edgeBins = new Map(), edgeCell = 0.25, cellKey = (x, z) => `${Math.floor(x / edgeCell)}:${Math.floor(z / edgeCell)}`
for (let id = 0; id < p.count; id++) {
  const key = cellKey(p.getX(id), p.getZ(id)), bin = edgeBins.get(key)
  if (bin) bin.push(id); else edgeBins.set(key, [id])
}
const seenEdges = new Set(); let discontinuousEdges = 0, maxDiscontinuity = 0, maxDetail
for (let i = 0; i < indices.length; i += 3) for (let edge = 0; edge < 3; edge++) {
  const a = indices[i + edge], b = indices[i + (edge + 1) % 3], key = a < b ? `${a}:${b}` : `${b}:${a}`
  if (seenEdges.has(key)) continue
  seenEdges.add(key)
  const ax = p.getX(a), az = p.getZ(a), bx = p.getX(b), bz = p.getZ(b), dx = bx - ax, dz = bz - az
  const lengthSquared = dx * dx + dz * dz
  if (lengthSquared < 1e-12) continue
  const length = Math.sqrt(lengthSquared)
  for (let gx = Math.floor((Math.min(ax, bx) - 0.0001) / edgeCell); gx <= Math.floor((Math.max(ax, bx) + 0.0001) / edgeCell); gx++) {
    for (let gz = Math.floor((Math.min(az, bz) - 0.0001) / edgeCell); gz <= Math.floor((Math.max(az, bz) + 0.0001) / edgeCell); gz++) {
      for (const vertex of edgeBins.get(`${gx}:${gz}`) ?? []) {
        if (vertex === a || vertex === b) continue
        const x = p.getX(vertex), z = p.getZ(vertex)
        const t = ((x - ax) * dx + (z - az) * dz) / lengthSquared
        if (t <= 0.001 || t >= 0.999 || Math.abs((x - ax) * dz - (z - az) * dx) / length > 0.0001) continue
        const error = Math.abs(p.getY(vertex) - (p.getY(a) + (p.getY(b) - p.getY(a)) * t))
        if (error > 0.0005) {
          discontinuousEdges++
          if (error > maxDiscontinuity) { maxDiscontinuity = error; maxDetail = { a, b, vertex, t, error, lateral: Math.abs((x - ax) * dz - (z - az) * dx) / length } }
        }
      }
    }
  }
}
assert.ok(maxDiscontinuity < 0.001, `三角形の辺に1mm以上の高さ不連続があります ${discontinuousEdges}辺・${JSON.stringify(maxDetail)}`)
let outside = 0
for (let i = 0; i < p.count; i++) {
  const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
  assert.ok([x, y, z].every(Number.isFinite) && d.isNearMappedRoadArea(x, z, 0.2))
  assert.ok(Math.abs(y - d.getUpperJunctionSurfaceHeight(x, z, points, index)) < 0.003)
  const q = d.getNearestRouteProjection(x, z, points, index)
  if (q.nearestDistance > d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2 + 0.2) {
    outside++
    assert.ok(y - d.getRoadsideParkingHeight(x, z, points, index) > 0.02,
      `地表余裕 ${JSON.stringify({ x, z, station: q.nearestDistanceMeters, distance: q.nearestDistance, y,
        ground: d.getRoadsideParkingHeight(x, z, points, index) })}`)
  }
}
assert.ok(outside > 30, '本線外の枝道が不足しています')
for (let i = 0; i < indices.length; i += 3) {
  const ids = [indices[i], indices[i + 1], indices[i + 2]]
  const avg = get => ids.reduce((sum, id) => sum + get(id), 0) / 3
  const x = avg(id => p.getX(id)), y = avg(id => p.getY(id)), z = avg(id => p.getZ(id))
  const q = d.getNearestRouteProjection(x, z, points, index)
  if (q.nearestDistance <= d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2 + 0.3) continue
  assert.ok(y - d.getRoadsideParkingHeight(x, z, points, index) > 0.02, '枝道が地表に埋まっています')
  const ground = d.getTerrainPlacementHeight(x, z, points, index, d.getTerrainHeight(x, z, points, index))
  assert.ok(y - ground > 0.02, '枝道が描画地形に埋まっています')
  assert.ok(Math.abs(y - d.getUpperJunctionSurfaceHeight(x, z, points, index)) < 0.1, '枝道の補間誤差が大きすぎます')
}
for (let station = 6525; station <= 6580; station += 0.5) for (const side of [-1, 1]) {
  const f = d.getRoadRenderPointAtDistance(station, points), n = d.getRoadCorridorNormalAtDistance(points, station)
  const half = d.getRoadSurfaceWidthAtDistance(station) / 2
  const x = f.x + n.x * half * side, z = f.z + n.z * half * side
  const q = d.getNearestRouteProjection(x, z, points, index)
  const road = q.nearestHeight + d.ROAD_SURFACE_Y_OFFSET_METERS
    + d.getRoadCrossfallHeight(Math.max(-half, Math.min(half, q.signedLateralDistance)), q.nearestDistanceMeters)
  assert.ok(Math.abs(d.getUpperJunctionSurfaceHeight(x, z, points, index) - road) < 0.004, '本線端に段差があります')
}
let minMain = Infinity, minArea = Infinity
for (const path of d.UPPER_JUNCTION_BARRIERS) for (let i = 1; i < path.length; i++) {
  const [ax, az] = path[i - 1], [bx, bz] = path[i]
  for (let j = 0; j <= 5; j++) {
    const x = ax + (bx - ax) * j / 5, z = az + (bz - az) * j / 5
    const q = d.getNearestRouteProjection(x, z, points, index)
    minMain = Math.min(minMain, q.nearestDistance - d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2)
    assert.equal(d.isNearJunctionArea(x, z, 0, d.UPPER_JUNCTION_RINGS), false)
    for (const ring of d.UPPER_JUNCTION_RINGS) for (let k = 0; k < ring.length; k++) {
      const [cx, cz] = ring[k], [dx, dz] = ring[(k + 1) % ring.length]
      const t = Math.max(0, Math.min(1, ((x - cx) * (dx - cx) + (z - cz) * (dz - cz)) / ((dx - cx) ** 2 + (dz - cz) ** 2 || 1)))
      minArea = Math.min(minArea, Math.hypot(x - cx - t * (dx - cx), z - cz - t * (dz - cz)))
    }
  }
}
assert.ok(minMain >= 2.1 && minArea >= 2.1, `衝突境界中心線の余裕不足 ${minMain} / ${minArea}`)
const barriers = d.createJunctionBarrierSegments(points, index, d.UPPER_JUNCTION_BARRIERS)
assert.ok(barriers.length > 100 && barriers.every(b => b.length > 0 && b.length <= 1.001 && b.position.every(Number.isFinite)))
let minColliderMain = Infinity, minColliderArea = Infinity
for (const { position: [cx, , cz], angle, length } of barriers) for (const lateral of [-1, 1]) for (const longitudinal of [-1, 1]) {
  const x = cx + Math.cos(angle) * lateral * 0.08 + Math.sin(angle) * longitudinal * (length + 0.15) / 2
  const z = cz - Math.sin(angle) * lateral * 0.08 + Math.cos(angle) * longitudinal * (length + 0.15) / 2
  const q = d.getNearestRouteProjection(x, z, points, index)
  minColliderMain = Math.min(minColliderMain, q.nearestDistance - d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2)
  for (const ring of d.UPPER_JUNCTION_RINGS) for (let edge = 0; edge < ring.length; edge++) {
    const [ax, az] = ring[edge], [bx, bz] = ring[(edge + 1) % ring.length], dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    minColliderArea = Math.min(minColliderArea, Math.hypot(x - ax - t * dx, z - az - t * dz))
  }
}
assert.ok(minColliderMain >= 2 && minColliderArea >= 2,
  `Collider外縁の余裕不足 ${minColliderMain} / ${minColliderArea}`)
await RAPIER.init()
const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(p.array), new Uint32Array(indices)))
world.step()
let hits = 0, skippedArea = 0
for (let i = 0; i + 2 < indices.length; i += 30) {
  const ids = [indices[i], indices[i + 1], indices[i + 2]]
  const avg = get => ids.reduce((sum, id) => sum + get(id), 0) / 3
  const [a, b, c] = ids
  const area = Math.abs((p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))
    - (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a))) / 2
  // 極細の耳切り三角形は単精度の衝突レイが不安定になる。
  if (area < 0.001) { skippedArea += area; continue }
  const x = avg(id => p.getX(id)), y = avg(id => p.getY(id)), z = avg(id => p.getZ(id))
  const hit = world.castRay(new RAPIER.Ray({ x, y: y + 10, z }, { x: 0, y: -1, z: 0 }), 20, true)
  assert.ok(hit && Math.abs(hit.timeOfImpact - 10) < 0.01, `衝突面の欠落 ${JSON.stringify({ i, x, y, z, vertices: ids.map(id => [p.getX(id), p.getY(id), p.getZ(id)]), hit: hit?.timeOfImpact })}`)
  hits++
}
assert.ok(hits > 50)
assert.ok(skippedArea < 0.1)
world.free(); geometry.dispose()
console.log(`山頂手前の交差部検証成功 ${p.count}頂点 / 衝突${hits}点 / Collider外縁 ${minColliderMain.toFixed(2)}m・${minColliderArea.toFixed(2)}m`)
