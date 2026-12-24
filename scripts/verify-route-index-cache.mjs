import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
const bundle = await build({ stdin: {
  contents: "export * from './routeSpatialIndex'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const { createRouteSegmentIndex, getRouteSegmentIndex, getNearestRouteProjection } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = Object.freeze(Array.from({ length: 64 }, (_, i) =>
  Object.freeze({ x: i * 8 - 100, z: Math.sin(i / 3) * 25, y: i / 2, distanceMeters: i * 8 })))
const cached = getRouteSegmentIndex(points), fresh = createRouteSegmentIndex(points)
assert.equal(getRouteSegmentIndex(points), cached, '同じ点列で共有')
assert.notEqual(getRouteSegmentIndex([...points]), cached, '別の点列には別の索引')
assert.notEqual(fresh, cached, '明示的な作成は独立')
assert.ok(Object.isFrozen(cached) && Object.isFrozen(cached.left) && Object.isFrozen(cached.left.left.segmentIndices ?? cached.left.left), '共有索引を変更できない')
for (let x = -120; x < 440; x += 11) for (let z = -40; z <= 40; z += 9)
  assert.deepEqual(getNearestRouteProjection(x, z, points, cached), getNearestRouteProjection(x, z, points, fresh))
assert.throws(() => getRouteSegmentIndex([]), RangeError)
const mutable = [{ x: 0, z: 0, y: 0, distanceMeters: 0 }, { x: 1, z: 0, y: 0, distanceMeters: 1 }]
const before = getRouteSegmentIndex(mutable)
mutable[1].x = 2000
const after = getRouteSegmentIndex(mutable)
assert.notEqual(after, before, '座標変更時は再生成')
assert.equal(after.maxX, 2000)
mutable.push({ x: 3000, z: 1, y: 0, distanceMeters: 2 })
assert.equal(getRouteSegmentIndex(mutable).maxX, 3000, '点数変更時は再生成')
console.log('道路索引共有検証成功: 同一点列・別点列・投影一致')
