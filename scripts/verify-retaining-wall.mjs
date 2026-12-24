import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './retainingWallGeometry'
      export * from './wallMossSurface'
      export * from './retainingWallSurface'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'
      export { Vector3, Mesh, MeshBasicMaterial, Raycaster, DoubleSide } from 'three'
      export { getRoadSurfaceWidthAtDistance } from './constants'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
// 壁面の周期境界と下部の湿りを確認する。
const wallPixels = data.createRetainingWallSurfacePixels()
assert.equal(wallPixels.length, data.RETAINING_WALL_TEXTURE_WIDTH * data.RETAINING_WALL_TEXTURE_HEIGHT * 4)
let lowerGreen = 0, upperGreen = 0
for (let i = 0; i < 64; i++) {
  const u = (i + 0.5) / 64
  const a = data.getRetainingWallSurfaceColor(0, i / 64), b = data.getRetainingWallSurfaceColor(1, i / 64)
  assert.deepEqual(a, b, '壁面の左右がつながっていません')
  const low = data.getRetainingWallSurfaceColor(u, 0.1), high = data.getRetainingWallSurfaceColor(u, 0.9)
  lowerGreen += low[1] - low[0]; upperGreen += high[1] - high[0]
}
assert.ok(lowerGreen / 64 > upperGreen / 64 + 2, '壁下部の苔と湿りが不足しています')
const wallUvGeometry = data.createRetainingWallGeometry(data.ROAD_RENDER_POINTS, [data.RETAINING_WALLS[0]])
const wallUv = wallUvGeometry.blocks.getAttribute('uv')
assert.ok(wallUv.getX(0) > 100 && wallUv.getY(0) >= 0 && wallUv.getY(2) > wallUv.getY(0))
for (let i = 0; i < wallUv.count; i++) assert.ok(wallUv.getY(i) >= -1e-6 && wallUv.getY(i) <= 1.000001)
wallUvGeometry.blocks.dispose(); wallUvGeometry.backing.dispose()
assert.equal(data.RETAINING_WALLS.length, 4)
let blockCount = 0
for (const spec of data.RETAINING_WALLS) {
  const courses = data.getRetainingWallCourses(spec)
  blockCount += courses.length
  for (let course = 0; course < spec.courseCount; course++) {
    const blocks = courses.filter(b => b.course === course)
    assert.equal(blocks[0].from, spec.fromDistanceMeters)
    assert.equal(blocks.at(-1).to, spec.toDistanceMeters)
    blocks.forEach((block, i) => {
      assert.ok(block.to > block.from && block.to - block.from <= spec.blockSpacingMeters + 1e-8)
      if (i) assert.equal(block.from, blocks[i - 1].to, 'ブロック区間が重複または欠落しています')
    })
    if (course % 2) assert.ok(Math.abs(blocks[0].to - spec.fromDistanceMeters - spec.blockSpacingMeters / 2) < 1e-8)
  }
  const geometry = data.createRetainingWallGeometry(data.ROAD_RENDER_POINTS, [spec])
  for (const mesh of [geometry.blocks, geometry.backing]) {
    const p = mesh.getAttribute('position'), n = mesh.getAttribute('normal'), index = mesh.getIndex()
    assert.ok([...p.array, ...n.array].every(Number.isFinite))
    assert.ok(index.count > 0 && index.count % 3 === 0)
    const a = new data.Vector3(), b = new data.Vector3(), c = new data.Vector3()
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(p, index.getX(i))
      b.fromBufferAttribute(p, index.getX(i + 1)).sub(a)
      c.fromBufferAttribute(p, index.getX(i + 2)).sub(a)
      assert.ok(b.cross(c).lengthSq() > 1e-10, '擁壁に面積ゼロの三角形があります')
    }
  }
  // 両側の壁で道路側の面が道路を向くことを確認する。
  const normal = geometry.blocks.getAttribute('normal')
  const frame = data.getRoadCorridorNormalAtDistance(data.ROAD_RENDER_POINTS, spec.fromDistanceMeters + 0.006)
  const facing = new data.Vector3(normal.getX(0), normal.getY(0), normal.getZ(0))
  const towardRoad = new data.Vector3(-frame.x * spec.side, 0, -frame.z * spec.side)
  assert.ok(facing.dot(towardRoad) > 0.98, '擁壁の表面が道路を向いていません')
  let vertex = 0
  for (const block of courses) {
    const divisions = Math.ceil((block.to - block.from - 0.012) / 0.4)
    for (let i = 0; i < divisions; i++) {
      const station = block.from + 0.006 + (block.to - block.from - 0.012) * (i + 0.5) / divisions
      const normalAt = data.getRoadCorridorNormalAtDistance(data.ROAD_RENDER_POINTS, station)
      const dot = normal.getX(vertex) * -normalAt.x * spec.side + normal.getZ(vertex) * -normalAt.z * spec.side
      assert.ok(dot > 0.8, `壁面が折り返しています ${station}m / 内積 ${dot}`)
      vertex += 24
    }
    vertex += 24
  }
  assert.equal(vertex, normal.count, '壁面の検査範囲が一致しません')
  for (const box of data.createRetainingWallColliders(data.ROAD_RENDER_POINTS, [spec])) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const station = box.from + (box.to - box.from) * t
      const p = data.getRoadRenderPointAtDistance(station)
      const normal = data.getRoadCorridorNormalAtDistance(data.ROAD_RENDER_POINTS, station)
      const offset = data.getRoadSurfaceWidthAtDistance(station) / 2 + spec.centerOffsetFromRoadEdgeMeters
      const dx = p.x + normal.x * offset * spec.side - box.position[0]
      const dz = p.z + normal.z * offset * spec.side - box.position[2]
      const x = dx * Math.cos(box.yaw) - dz * Math.sin(box.yaw)
      const z = dx * Math.sin(box.yaw) + dz * Math.cos(box.yaw)
      const y = p.y - 0.15 + spec.courseCount * spec.courseHeightMeters / 2 - box.position[1]
      assert.ok(Math.abs(x) < 0.025 && Math.abs(z) <= box.halfExtents[2] + 0.025
        && Math.abs(y) <= box.halfExtents[1] + 0.005, `擁壁の衝突形状が離れています ${station}m / xyz ${[x, y, z]} / 半径 ${box.halfExtents}`)
    }
  }
  const material = new data.MeshBasicMaterial({ side: data.DoubleSide })
  const blocks = new data.Mesh(geometry.blocks, material), core = new data.Mesh(geometry.backing, material)
  blocks.updateMatrixWorld(); core.updateMatrixWorld()
  const ray = new data.Raycaster()
  const testBlocks = courses.filter(b => b.course === 0)
  for (const i of [1, Math.floor(testBlocks.length / 2), testBlocks.length - 2]) {
    for (const joint of [false, true]) {
      const station = joint ? testBlocks[i].from : (testBlocks[i].from + testBlocks[i].to) / 2
      const p = data.getRoadRenderPointAtDistance(station)
      const normal = data.getRoadCorridorNormalAtDistance(data.ROAD_RENDER_POINTS, station)
      const direction = new data.Vector3(normal.x * spec.side, 0, normal.z * spec.side)
      ray.set(new data.Vector3(p.x, p.y - 0.15 + spec.courseHeightMeters / 2, p.z), direction)
      const hits = ray.intersectObjects([blocks, core])
      const expected = data.getRoadSurfaceWidthAtDistance(station) / 2 + spec.centerOffsetFromRoadEdgeMeters - 0.22
        + (joint ? 0.04 : 0)
      assert.ok(hits.length && Math.abs(hits[0].distance - expected) < 0.06,
        `壁面または目地の背面がずれています ${station}m / 目地${joint} / 実測判定${hits[0]?.distance} / 期待${expected}`)
      if (!joint) assert.equal(hits[0].object, blocks, 'ブロック面が背面に隠れています')
      else assert.equal(hits[0].object, core, '目地の奥が連続面に接続していません')
    }
  }
  material.dispose()
  geometry.blocks.dispose()
  geometry.backing.dispose()
}
const moss = data.createWallMossPixels()
for (const spec of data.RETAINING_WALLS) {
  const height = spec.courseCount * spec.courseHeightMeters
  for (let i = 0; i <= 100; i++) {
    const roll = (i / 100 - 0.5) * Math.PI
    const patch = data.fitWallMossPatch(height, 0.38, 0.105, roll, i / 100)
    const extent = 1.16 * Math.hypot(patch.width * Math.sin(roll), patch.height * Math.cos(roll))
    assert.ok(patch.center - extent >= 0.009999 && patch.center + extent <= height - 0.009999,
      '苔が壁の上下端からはみ出しています')
  }
}
assert.equal(moss.length, 128 * 128 * 4)
let centerCoverage = 0, edgeCoverage = 0, centerCount = 0, edgeCount = 0
const tones = new Set()
for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
  const i = (y * 128 + x) * 4, radius = Math.hypot(x - 63.5, y - 63.5) / 64
  if (radius < 0.4) { centerCoverage += moss[i + 3]; centerCount++ }
  if (radius > 0.85 && radius < 1) { edgeCoverage += moss[i + 3]; edgeCount++ }
  tones.add(moss[i])
}
assert.ok(centerCoverage / centerCount > edgeCoverage / edgeCount && tones.size > 50, '苔の縁と表面の濃淡を確認してください')
assert.deepEqual(moss, data.createWallMossPixels(), '苔の模様が再現できません')
console.log(`擁壁確認: ${data.RETAINING_WALLS.length}区間・${blockCount}ブロック、目地・段のずれ・面の向き・三角形を検証`)
