import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './canopyLod'; export * from './forestUnderstory'; export * from './spatialInstances';
    export * from './staticLodTransforms';
    export { Group, LOD, PerspectiveCamera, Matrix4, BoxGeometry, MeshBasicMaterial } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const geometry = new d.BoxGeometry(), material = new d.MeshBasicMaterial()
const entries = [{ matrix: new d.Matrix4().makeTranslation(10, 2, 5) }]
const lods = [
  d.createCanopyLodCell(entries, geometry, geometry, material, geometry, material, undefined, true, 90, 200, true, true),
  d.createCanopyLodCell(entries, geometry, geometry, material, undefined, undefined, undefined, true, 90, 200, true, true),
  d.createUnderstoryLodCell(entries, geometry, geometry, material),
  d.createDistanceLimitedInstanceCell(entries, geometry, material, 100, false),
]
const root = new d.Group(), parent = new d.Group()
root.add(parent); parent.add(...lods)
root.updateMatrixWorld(true)
let updates = 0
const child = lods[0].children[0]
const update = child.updateMatrixWorld.bind(child)
child.updateMatrixWorld = (...args) => { updates++; return update(...args) }
root.updateMatrixWorld(true)
assert.equal(updates, 0, '静止区画の子行列を再計算しています')
parent.position.set(4, 5, 6); parent.rotation.y = 0.7; parent.scale.set(2, 3, 4)
root.updateMatrixWorld(true)
assert.equal(updates, 1)
// 同一描画周期に親を再移動した場合も反映する。
parent.position.x = 12
root.updateMatrixWorld(true)
assert.equal(updates, 2)
for (const lod of lods) lod.traverse(object => {
  const expected = object.parent ? new d.Matrix4().multiplyMatrices(object.parent.matrixWorld, object.matrix) : object.matrix
  assert.ok(object.matrixWorld.equals(expected), '親の変換が反映されていません')
})
const other = new d.Group()
other.position.set(-8, 0, 2); root.add(other); other.add(lods[0])
root.updateMatrixWorld(true)
assert.equal(updates, 3, '親の変更が反映されていません')
assert.ok(lods[0].matrixWorld.equals(new d.Matrix4().multiplyMatrices(other.matrixWorld, lods[0].matrix)))
const probe = new d.LOD()
let selections = 0
probe.update = () => { selections++ }
d.cacheStaticLodTransforms(probe)
root.add(probe)
const camera = new d.PerspectiveCamera()
camera.updateMatrixWorld(true)
root.updateMatrixWorld(true)
probe.update(camera); probe.update(camera)
assert.equal(selections, 1)
camera.rotation.y = 1; camera.updateMatrixWorld(true); probe.update(camera)
assert.equal(selections, 1, '視線だけの変更で距離を再判定しています')
camera.position.x = 1; camera.updateMatrixWorld(true); probe.update(camera)
camera.zoom = 2; probe.update(camera)
assert.equal(selections, 3)
probe.parent.position.x = 3
root.updateMatrixWorld(true); probe.update(camera)
assert.equal(selections, 4, '親の移動後にLODが更新されていません')
geometry.dispose(); material.dispose()
console.log('静的LOD行列検証成功 静止・親変換・再配置')
