import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './retainingWallGeometry'
      export * from './wallMossSurface'
      export { OBSERVED_CURVE_FIXTURE } from './roadFixtures'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
      export { Vector3 } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const wall = data.OBSERVED_CURVE_FIXTURE
const courses = data.getRetainingWallCourses()
for (let course = 0; course < wall.retainingWallCourseCount; course++) {
  const blocks = courses.filter(b => b.course === course)
  assert.equal(blocks[0].from, wall.fromDistanceMeters)
  assert.equal(blocks.at(-1).to, wall.toDistanceMeters)
  blocks.forEach((block, i) => {
    assert.ok(block.to > block.from && block.to - block.from <= wall.retainingWallBlockSpacingMeters + 1e-8)
    if (i) assert.equal(block.from, blocks[i - 1].to, 'ブロック区間が重複または欠落しています')
  })
  if (course % 2) assert.ok(Math.abs(blocks[0].to - wall.fromDistanceMeters - wall.retainingWallBlockSpacingMeters / 2) < 1e-8)
}
const geometry = data.createRetainingWallGeometry(data.ROAD_RENDER_POINTS)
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
// 道路側の面が道路を向いていることを確認する。
const normal = geometry.blocks.getAttribute('normal')
const frame = data.getRoadRenderPointAtDistance(wall.fromDistanceMeters + 0.006)
const facing = new data.Vector3(normal.getX(0), normal.getY(0), normal.getZ(0))
const towardRoad = new data.Vector3(Math.cos(frame.heading) * wall.side, 0, -Math.sin(frame.heading) * wall.side)
assert.ok(facing.dot(towardRoad) > 0.98, '擁壁の表面が道路を向いていません')
geometry.blocks.dispose()
geometry.backing.dispose()
const moss = data.createWallMossPixels()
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
console.log(`擁壁確認: ${courses.length}ブロック、目地・段のずれ・面の向き・三角形を検証`)
