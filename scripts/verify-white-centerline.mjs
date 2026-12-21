import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadMeshSampling'; export * from './roadGeometry'; export * from './roadMesh';
    export * from './whiteCenterLineGeometry'; export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
assert.equal(d.getRoadSegmentStyle(5111.9), 'orange')
assert.equal(d.hasOrangeCenterLineAt(5195), true)
for (const s of [5112, 5120, 5150, 5194.9]) {
  assert.equal(d.hasOrangeCenterLineAt(s), false)
  const section = d.WHITE_CENTERLINE_SECTIONS.find(v => s >= v.fromDistanceMeters && s < v.toDistanceMeters)
  assert.ok(section && section.lateralOffsetMeters === 0.5)
  assert.ok(d.getWhiteCenterLineProgress(s, section) < section.dashLengthMeters)
}
let checked = 0, maxError = 0
for (const [from, to] of [[2299, 2351], [5110, 5197], [5798, 5812]]) {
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
