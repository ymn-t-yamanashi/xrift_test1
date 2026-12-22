import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadMeshSampling'; export * from './roadGeometry'; export * from './roadMesh';
    export * from './whiteCenterLineGeometry'; export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const earlyDashes = d.WHITE_CENTERLINE_SECTIONS.find(v => v.fromDistanceMeters === 1750)
assert.equal(earlyDashes.patternOffsetMeters, 3)
assert.ok(d.getWhiteCenterLineProgress(1957.1, earlyDashes) < earlyDashes.dashLengthMeters)
assert.ok(d.getWhiteCenterLineProgress(1954.1, earlyDashes) >= earlyDashes.dashLengthMeters)
const joinedDashes = d.WHITE_CENTERLINE_SECTIONS.find(v => v.fromDistanceMeters === 2297)
assert.ok(d.getWhiteCenterLineProgress(2297.5, joinedDashes) >= joinedDashes.dashLengthMeters)
assert.ok(d.getWhiteCenterLineProgress(2298.5, joinedDashes) < joinedDashes.dashLengthMeters)
assert.ok(d.getWhiteCenterLineProgress(2300.5, joinedDashes) < joinedDashes.dashLengthMeters)
assert.equal(d.getRoadSegmentStyle(5111.9), 'orange')
assert.equal(d.hasOrangeCenterLineAt(5195), true)
for (const s of [5112, 5120, 5150, 5194.9]) {
  assert.equal(d.hasOrangeCenterLineAt(s), false)
  const section = d.WHITE_CENTERLINE_SECTIONS.find(v => s >= v.fromDistanceMeters && s < v.toDistanceMeters)
  assert.ok(section)
  assert.ok(d.getWhiteCenterLineProgress(s, section) < section.dashLengthMeters)
}
for (const [s, offset] of [[5112, 0.5], [5114, 0.8], [5125, 0.5], [5138, 0.25], [5160, 0.5], [5182, 1], [5185, 0.2]]) {
  const section = d.WHITE_CENTERLINE_SECTIONS.find(v => s >= v.fromDistanceMeters && s < v.toDistanceMeters)
  assert.ok(section)
  assert.ok(Math.abs(d.getWhiteCenterLineOffset(s, section) - offset) < 1e-9, '5.1km付近の白線位置が不連続です')
}
for (const s of [6359, 6375, 6388, 6397.9, 6398.5, 6411, 6462, 6463, 6499, 6529.9, 6531, 6559]) {
  assert.equal(d.hasOrangeCenterLineAt(s), false, '県オルソの白線区間に橙色線があります')
  const section = d.WHITE_CENTERLINE_SECTIONS.find(v => s >= v.fromDistanceMeters && s < v.toDistanceMeters)
  assert.ok(section, '県オルソで判読した白線がありません')
}
for (const s of [6402, 6430, 6458, 6532.4, 6542.4, 6557.9]) {
  assert.equal(d.getRoadSegmentStyle(s), 'unmarked', '白線断片の間に線があります')
  assert.equal(d.hasOrangeCenterLineAt(s), false)
}
const summitSection = d.WHITE_CENTERLINE_SECTIONS.find(v => v.fromDistanceMeters === 6370)
assert.ok(Math.abs(d.getWhiteCenterLineOffset(6375, summitSection) + 1.2) < 1e-9)
let checked = 0, maxError = 0
for (const [from, to] of [[2299, 2351], [5110, 5197], [5798, 5812], [6358, 6402], [6461, 6532], [6530, 6561]]) {
  const points = d.ROAD_RENDER_POINTS.filter(p => p.distanceMeters >= from && p.distanceMeters <= to)
  const samples = d.getRoadMeshSampleIndices(points)
  const road = d.createRoadGeometry(points, samples), paint = d.createWhiteCenterLineGeometry(points, samples)
  const material = new d.MeshBasicMaterial({ side: d.DoubleSide }), mesh = new d.Mesh(road, material)
  mesh.updateMatrixWorld()
  const pos = paint.getAttribute('position'), index = paint.getIndex()
  assert.ok(index.count > 0)
  for (let i = 0; i < index.count; i += 18) {
    const center = new d.Vector3()
    for (let j = 0; j < 3; j++) center.add(new d.Vector3().fromBufferAttribute(pos, index.getX(i + j)))
    center.multiplyScalar(1 / 3)
    const ray = new d.Raycaster(center.clone().add(new d.Vector3(0, 2, 0)), new d.Vector3(0, -1, 0))
    const hit = ray.intersectObject(mesh)[0]
    assert.ok(hit, '白線が道路面から外れています')
    const error = Math.abs(center.y - hit.point.y - 0.001)
    maxError = Math.max(maxError, error)
    assert.ok(error < 0.0006, `白線の横断勾配誤差 ${from}m / ${i} / ${error}m`)
    checked++
  }
  road.dispose(); paint.dispose(); material.dispose()
}
console.log(`白い中央線検証成功: ${checked}点 / 路面との高さ差の誤差最大 ${(maxError * 1000).toFixed(3)}mm`)
