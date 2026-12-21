import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import RAPIER from '../nihondaira-world/node_modules/@dimforge/rapier3d-compat/rapier.cjs'

const bundle = await build({
  stdin: {
    contents: `
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'
      export { COURSE_START_DISTANCE_METERS, COURSE_END_DISTANCE_METERS } from './route'
      export { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
      export { getRoadCrossfallHeight } from './roadCrossfall'
      export { createRoadGeometry } from './roadMesh'
      export { getRoadMeshSampleIndices } from './roadMeshSampling'
      export { createSummitParkingSurface } from './summitParkingSurface'
      export { createRoadParkingCollision } from './roadParkingCollision'
      export { getSummitRoadGroundHeight } from './summitRoadSurface'
      export { SUMMIT_ROAD_FROM, SUMMIT_ROAD_TO, SUMMIT_VIRTUAL_FENCE_FROM, SUMMIT_VIRTUAL_FENCE_TO } from './summitRoadRange'
      export { getSummitVirtualFencePath } from './summitVirtualFence'
      export { getGuardrailCenter } from './guardrailGeometry'
      export { getGuardrailSampleIndices } from './guardrailGeometry'
      export { hasGuardrailCollisionAt, hasVirtualGuardrailAt, GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS } from './roadFixtures'
      export { isSummitVirtualFenceStation } from './summitVirtualFence'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS
const road = d.createRoadGeometry(points, d.getRoadMeshSampleIndices(points))
const parking = d.createSummitParkingSurface(points)
const [vertices, indices] = d.createRoadParkingCollision(road, parking)
// 水平面で裏返った道路三角形は接地面を重ね、端部の高さを乱す。
const positions = road.getAttribute('position'), triangles = road.getIndex()
for (let i = 0; i < triangles.count; i += 3) {
  const a = triangles.getX(i), b = triangles.getX(i + 1), c = triangles.getX(i + 2)
  const signed = (positions.getX(b) - positions.getX(a)) * (positions.getZ(c) - positions.getZ(a))
    - (positions.getZ(b) - positions.getZ(a)) * (positions.getX(c) - positions.getX(a))
  assert.ok(signed <= 0.00001, `道路三角形が裏返っています ${i / 3} / ${signed}`)
}
await RAPIER.init()
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
try {
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices), fixed)
  world.step()
  for (const side of [-1, 1]) {
  const fence = d.getSummitVirtualFencePath(points, side)
  for (const [p, station] of [[fence[0], d.SUMMIT_VIRTUAL_FENCE_FROM], [fence.at(-1), d.SUMMIT_VIRTUAL_FENCE_TO]]) {
    const i = points.findIndex(point => Math.abs(point.distanceMeters - station) < 1e-7)
    const expected = d.getGuardrailCenter(points, i, side, 2)
    assert.ok(Math.hypot(p.x - expected.x, p.y - expected.y, p.z - expected.z) < 0.002, '山頂仮想柵の接続がずれています')
  }
  for (let i = 1; i < fence.length; i++) {
    const a = fence[i - 1], b = fence[i]
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1))
    for (let j = 0; j <= steps; j++) for (let k = 0; k < 24; k++) {
      const t = j / steps, angle = k * Math.PI / 12
      const x = a.x + (b.x - a.x) * t + 1.95 * Math.cos(angle)
      const z = a.z + (b.z - a.z) * t + 1.95 * Math.sin(angle)
      const hit = world.castRay(new RAPIER.Ray({ x, y: Math.max(a.y, b.y) + 10, z }, { x: 0, y: -1, z: 0 }), 25, true)
      assert.ok(!hit, `山頂仮想柵が舗装に近すぎます ${i} / ${j}`)
    }
  }
  }
  for (const side of [-1, 1]) {
    const samples = d.getGuardrailSampleIndices(points, side, d.GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, d.hasGuardrailCollisionAt)
    for (let j = 1; j < samples.length; j++) {
      const a = samples[j - 1], b = samples[j], station = (points[a].distanceMeters + points[b].distanceMeters) / 2
      const virtual = d.hasVirtualGuardrailAt(station, side), summit = station >= 6620 && station <= 6675
      if ((!virtual && !summit) || !d.hasGuardrailCollisionAt(station, side) || d.isSummitVirtualFenceStation(station, side)) continue
      const clearance = virtual ? 2 : 0.35
      const start = d.getGuardrailCenter(points, a, side, clearance), end = d.getGuardrailCenter(points, b, side, clearance)
      const steps = Math.max(1, Math.ceil(Math.hypot(end.x - start.x, end.z - start.z) / (summit ? 0.05 : 1)))
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, x = start.x + (end.x - start.x) * t, z = start.z + (end.z - start.z) * t
        const count = virtual ? 24 : 1
        for (let n = 0; n < count; n++) {
          const angle = n * Math.PI * 2 / count, radius = virtual ? 1.9 : 0
          const hit = world.castRay(new RAPIER.Ray({ x: x + radius * Math.cos(angle),
            y: Math.max(start.y, end.y) + 10, z: z + radius * Math.sin(angle) }, { x: 0, y: -1, z: 0 }), 25, true)
          assert.ok(!hit, `柵が舗装に接近しています ${station}m / ${side}`)
        }
      }
    }
  }
  let checks = 0, maxError = 0, worst = ''
  // 車道と路肩の内側を1m間隔で調べ、実際のRapier衝突面と照合する。
  // 始端の三角形の境界上を避け、最初の描画断面の内側から調べる。
  const start = points[0].distanceMeters + 0.1, end = d.COURSE_END_DISTANCE_METERS - 0.01
  const stations = Array.from({ length: Math.ceil(end - start) }, (_, i) => start + i)
  stations.push(end)
  for (const station of stations) {
    const p = d.getRoadRenderPointAtDistance(station)
    const normal = d.getRoadCorridorNormalAtDistance(points, station)
    const half = d.getRoadSurfaceWidthAtDistance(station) / 2
    for (const fraction of [-0.85, -0.5, 0, 0.5, 0.85]) {
      const lateral = half * fraction
      const x = p.x + normal.x * lateral, z = p.z + normal.z * lateral
      const expected = station > d.SUMMIT_ROAD_FROM && station < d.SUMMIT_ROAD_TO
        ? d.getSummitRoadGroundHeight(points, x, z) + d.ROAD_SURFACE_Y_OFFSET_METERS
        : p.y + d.ROAD_SURFACE_Y_OFFSET_METERS + d.getRoadCrossfallHeight(lateral, station)
      const hit = world.castRay(new RAPIER.Ray({ x, y: expected + 2, z }, { x: 0, y: -1, z: 0 }), 4, true)
      assert.ok(hit, `道路衝突面に穴があります ${station.toFixed(3)}m / 横比${fraction}`)
      const error = Math.abs(2 - hit.timeOfImpact)
      if (error > maxError) { maxError = error; worst = `${station.toFixed(3)}m / 横比${fraction}` }
      assert.ok(error < 0.2, `道路衝突面の高さがずれています ${worst} / ${error.toFixed(3)}m`)
      checks++
    }
  }
  console.log(`徒歩コース衝突検証成功: ${checks}点 / 最大高さ差 ${maxError.toFixed(4)}m / ${worst}`)
  // 同じ衝突面の上をカプセルで連続移動し、道路終点から駐車場へ進む。
  const dt = 1 / 30, speed = 5, radius = 0.3, halfHeight = 0.55
  world.timestep = dt
  const first = d.getRoadRenderPointAtDistance(d.COURSE_START_DISTANCE_METERS)
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
    .setTranslation(first.x, first.y + d.ROAD_SURFACE_Y_OFFSET_METERS + radius + halfHeight + 0.02, first.z))
  const capsule = world.createCollider(RAPIER.ColliderDesc.capsule(halfHeight, radius), body)
  const controller = world.createCharacterController(0.01)
  controller.enableSnapToGround(0.15)
  controller.setMaxSlopeClimbAngle(Math.PI / 4)
  world.step()
  let walkSteps = 0, maxTrackingError = 0, ungrounded = 0, longestAir = 0
  const moveTo = (x, z) => {
    const pos = body.translation()
    const dx = x - pos.x, dz = z - pos.z, distance = Math.hypot(dx, dz)
    const scale = distance > speed * dt * 1.2 ? speed * dt * 1.2 / distance : 1
    controller.computeColliderMovement(capsule, { x: dx * scale, y: -0.06, z: dz * scale })
    const movement = controller.computedMovement()
    body.setNextKinematicTranslation({ x: pos.x + movement.x, y: pos.y + movement.y, z: pos.z + movement.z })
    world.step()
    const next = body.translation(), error = Math.hypot(next.x - x, next.z - z)
    maxTrackingError = Math.max(maxTrackingError, error)
    ungrounded = controller.computedGrounded() ? 0 : ungrounded + 1
    longestAir = Math.max(longestAir, ungrounded)
    walkSteps++
    assert.ok(error < 0.4, `連続移動が停止しました ${walkSteps} step / 横ずれ ${error.toFixed(3)}m`)
    assert.ok(ungrounded < 10, `連続移動中に接地を失いました ${walkSteps} step`)
    assert.ok(Number.isFinite(next.y), 'カプセルの高さが不正です')
  }
  const from = d.COURSE_START_DISTANCE_METERS, to = d.COURSE_END_DISTANCE_METERS
  const count = Math.ceil((to - from) / (speed * dt))
  for (let i = 1; i <= count; i++) {
    const p = d.getRoadRenderPointAtDistance(from + (to - from) * i / count)
    moveTo(p.x, p.z)
  }
  const endPoint = d.getRoadRenderPointAtDistance(to), layout = parking.layout
  const parkingSteps = Math.ceil(Math.hypot(layout.centerX - endPoint.x, layout.centerZ - endPoint.z) / (speed * dt))
  for (let i = 1; i <= parkingSteps; i++) {
    const t = i / parkingSteps
    moveTo(endPoint.x * (1 - t) + layout.centerX * t, endPoint.z * (1 - t) + layout.centerZ * t)
  }
  for (let i = 1; i <= parkingSteps; i++) {
    const t = i / parkingSteps
    moveTo(layout.centerX * (1 - t) + endPoint.x * t, layout.centerZ * (1 - t) + endPoint.z * t)
  }
  for (let i = 1; i <= count; i++) {
    const p = d.getRoadRenderPointAtDistance(to - (to - from) * i / count)
    moveTo(p.x, p.z)
  }
  console.log(`連続カプセル移動成功: ${walkSteps}ステップ / 最大横ずれ ${maxTrackingError.toFixed(3)}m / 最長非接地 ${longestAir}ステップ`)
  world.removeCharacterController(controller)
} finally {
  world.free()
  road.dispose()
  parking.surface.dispose()
  parking.markings.dispose()
}
