import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './aerialRoadMedian'; export * from './roadMeshSampling';
    export * from './roadMesh'; export * from './roadGeometry'; export * from './constants';
    export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const profile = d.AERIAL_MEDIAN_PROFILE, from = profile[0][0], to = profile.at(-1)[0]
assert.equal(d.hasOrangeCenterLineAt(from - 0.1), true)
assert.equal(d.hasOrangeCenterLineAt(to), true)
for (let s = from; s < to; s += 0.1) {
  assert.equal(d.hasOrangeCenterLineAt(s), false)
  const [center, width] = d.getAerialMedianAt(s)
  assert.ok(width >= 0 && Math.abs(center) + width / 2 + 0.07 < d.getRoadWidthAtDistance(s) / 2)
}
const points = d.ROAD_RENDER_POINTS.filter(p => p.distanceMeters >= from - 2 && p.distanceMeters <= to + 2)
const road = d.createRoadGeometry(points, d.getRoadMeshSampleIndices(points))
const paint = d.createAerialMedianGeometry(d.ROAD_RENDER_POINTS)
const material = new d.MeshBasicMaterial({ side: d.DoubleSide }), mesh = new d.Mesh(road, material)
mesh.updateMatrixWorld()
const position = paint.getAttribute('position'), index = paint.getIndex()
let checked = 0
for (let i = 0; i < index.count; i += 3) {
  const center = new d.Vector3()
  for (let j = 0; j < 3; j++) center.add(new d.Vector3().fromBufferAttribute(position, index.getX(i + j)))
  center.multiplyScalar(1 / 3)
  const ray = new d.Raycaster(center.clone().add(new d.Vector3(0, 2, 0)), new d.Vector3(0, -1, 0))
  const hit = ray.intersectObject(mesh)[0]
  assert.ok(hit && Math.abs(center.y - hit.point.y - 0.004) < 0.002, '中央塗装と路面が接続していません')
  checked++
}
road.dispose(); paint.dispose(); material.dispose()
console.log('中央の二重線・斜線検証成功: ' + checked + '面 / 路面高との照合')
