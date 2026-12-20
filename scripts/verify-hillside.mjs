import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { ESTIMATED_HILLSIDES, getEstimatedHillsideRise, getHillsideStrength, getHillsideTerrainRise } from './terrainHillside'
      export { HILLSIDE_WALL, createHillsideWallParts, createHillsideWallBacking } from './hillsideWall'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { getTerrainHeight } from './terrainHeight'
      export { getShoulderSurfaceHeight } from './terrainShoulder'
      export { createStoneBlockGeometry } from './stoneBlockGeometry'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = data.ROAD_RENDER_POINTS
const index = data.createRouteSegmentIndex(points)
for (const section of data.ESTIMATED_HILLSIDES) {
  const mid = (section.fromMeters + section.toMeters) / 2
  const halfWidth = data.getRoadSurfaceWidthAtDistance(mid) / 2
  const rise = (station, offset) => data.getEstimatedHillsideRise(station, offset, halfWidth)
  assert.equal(rise(section.fromMeters, section.side * (halfWidth + 30)), 0)
  assert.equal(rise(section.toMeters, section.side * (halfWidth + 30)), 0)
  assert.equal(rise(mid, -section.side * (halfWidth + 30)), 0)
  assert.equal(rise(mid, section.side * (halfWidth + 0.5)), 0, '路面付近が隆起しています')
  assert.ok(rise(mid, section.side * (halfWidth + 32)) > section.riseMeters * 0.99)
  assert.equal(rise(mid, section.side * (halfWidth + 91)), 0)
  let last = 0
  for (let d = 0; d <= 90; d += 0.1) {
    const current = rise(mid, section.side * (halfWidth + d))
    assert.ok(Math.abs(current - last) < 0.5, '横断方向の斜面が不連続です')
    last = current
  }
  for (let station = section.fromMeters + 1; station < section.toMeters; station += 2) {
    const p = data.getRoadRenderPointAtDistance(station)
    const offset = data.getRoadSurfaceWidthAtDistance(station) / 2 + 12
    const x = p.x - Math.cos(p.heading) * offset * section.side
    const z = p.z + Math.sin(p.heading) * offset * section.side
    const projected = data.getNearestRouteProjection(x, z, points, index)
    assert.equal(Math.sign(projected.signedLateralDistance), section.side, '山側の符号が逆です')
    assert.ok(projected.nearestDistance <= offset + 0.1, '最近道路の距離が不正です')
    assert.ok(Number.isFinite(data.getTerrainHeight(x, z, points, index).height))
  }
}
const { blocks, colliders } = data.createHillsideWallParts()
assert.ok(blocks.length > 700 && colliders.length > 150)
assert.ok(blocks.every((b) => b.scale.every((v) => v > 0) && b.position.every(Number.isFinite)))
assert.ok(colliders.every((b) => b.halfExtents.every((v) => v > 0)))
const wall = data.HILLSIDE_WALL
for (const block of blocks) {
  const projection = data.getNearestRouteProjection(block.position[0], block.position[2], points, index)
  const clearance = projection.nearestDistance - data.getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2
  assert.ok(clearance > wall.thicknessMeters / 2, '擁壁が道路へ侵入しています')
  assert.equal(Math.sign(projection.signedLateralDistance), wall.side)
}
for (let station = 0; station < 6985; station += 10) {
  const p = data.getRoadRenderPointAtDistance(station)
  assert.equal(data.getHillsideTerrainRise(p.x, p.z, points, 0, data.getRoadSurfaceWidthAtDistance(station) / 2), 0,
    '道路中心が隆起しています')
}
for (let station = wall.fromMeters + 40; station < wall.toMeters - 40; station += 2) {
  const p = data.getRoadRenderPointAtDistance(station)
  const edge = data.getRoadSurfaceWidthAtDistance(station) / 2
  const offset = edge + wall.offsetFromRoadEdgeMeters + wall.thicknessMeters / 2
  const x = p.x - Math.cos(p.heading) * offset * wall.side
  const z = p.z + Math.sin(p.heading) * offset * wall.side
  const ground = data.getTerrainHeight(x, z, points, index).height
  const top = p.y + wall.baseOffsetMeters + wall.courseHeightMeters * wall.courseCount
  assert.ok(ground < top + 0.05, `石積み背面が天端を超えています ${station}m`)
}
const backing = data.createHillsideWallBacking()
assert.ok(backing.getIndex().count > 0 && [...backing.getAttribute('normal').array].every(Number.isFinite))
backing.dispose()
const stone = data.createStoneBlockGeometry()
assert.equal(stone.getAttribute('position').count, stone.getAttribute('uv').count)
assert.ok([...stone.getAttribute('normal').array].every(Number.isFinite))
assert.ok([...stone.getAttribute('uv').array].every((v) => v >= 0 && v <= 1))
stone.dispose()
const shoulderPoint = { ...data.getRoadRenderPointAtDistance(4214), distanceMeters: 4214 }
const shoulderEdge = data.getRoadSurfaceWidthAtDistance(4214) / 2
const shoulderOuter = shoulderPoint.y + 0.45
assert.equal(data.getShoulderSurfaceHeight(shoulderPoint, 1, shoulderEdge + 3, shoulderOuter), shoulderOuter)
assert.ok(data.getShoulderSurfaceHeight(shoulderPoint, 1, shoulderEdge + 1.4, shoulderOuter)
  > data.getShoulderSurfaceHeight(shoulderPoint, 1, shoulderEdge + 0.6, shoulderOuter) + 0.3,
  '旧歩道橋付近の背面斜面が路肩に接続していません')
console.log(`山側地形検証成功: ${data.ESTIMATED_HILLSIDES.length}区間 / 石積み${blocks.length}ブロック・衝突${colliders.length}個 / 路面・反対側・端部`)
