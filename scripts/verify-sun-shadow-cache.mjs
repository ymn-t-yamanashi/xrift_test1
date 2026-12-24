import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './sunShadowCache'; export { Scene, DirectionalLight, Mesh, BoxGeometry,
    MeshBasicMaterial, InstancedMesh, Texture, Group } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const scene = new d.Scene(), light = new d.DirectionalLight(), group = new d.Group()
const geometry = new d.BoxGeometry(), material = new d.MeshBasicMaterial(), mesh = new d.Mesh(geometry, material)
mesh.castShadow = true
scene.add(light, light.target, group); group.add(mesh)
const update = d.createSunShadowCache(1000)
const shadowMode = { autoUpdate: false, needsUpdate: false }
d.setSunShadowCacheMode(shadowMode, false)
assert.deepEqual(shadowMode, { autoUpdate: true, needsUpdate: true })
shadowMode.needsUpdate = false
d.setSunShadowCacheMode(shadowMode, false)
assert.equal(shadowMode.needsUpdate, false)
d.setSunShadowCacheMode(shadowMode, true)
assert.deepEqual(shadowMode, { autoUpdate: false, needsUpdate: true })
let time = 0
const check = expected => {
  scene.updateMatrixWorld(true)
  assert.equal(update(scene, light, time++), expected)
}
check(true); check(false)
mesh.position.x = 0.003; check(false)
mesh.position.x = 0.006; check(true); check(false)
group.visible = false; check(true); check(false)
group.visible = true; check(true)
light.target.position.x = 2; check(true); check(true); check(false)
let traversals = 0
const traverseVisible = scene.traverseVisible.bind(scene)
scene.traverseVisible = (...args) => { traversals++; return traverseVisible(...args) }
light.position.x += 1
mesh.position.z = 2
check(true)
assert.equal(traversals, 0, '光源移動中に不要な全走査をしています')
// 光源移動中の形状変更が戻った場合も、最後の影を再同期する。
mesh.position.z = 0
check(true); check(false)
assert.ok(traversals >= 2)
material.needsUpdate = true; check(true); check(false)
material.map = new d.Texture(); check(true)
material.map.needsUpdate = true; check(true); check(false)
geometry.getAttribute('position').needsUpdate = true; check(true); check(false)
geometry.setDrawRange(3, 6); check(true); check(false)
geometry.setDrawRange(3, 3); check(true); check(false)
geometry.setDrawRange(0, Infinity); check(true); check(false)
// 同じバージョン番号の属性への差し替えも検出する。
const positions = geometry.getAttribute('position')
geometry.setAttribute('position', positions.clone()); check(true); check(false)
const normals = geometry.getAttribute('normal')
geometry.setAttribute('normal', normals.clone()); check(true); check(false)
const indices = geometry.index
geometry.setIndex(indices.clone()); check(true); check(false)
material.visible = false; check(true); check(false)
material.visible = true; check(true); check(false)
material.shadowSide = 1; check(true); check(false)
material.alphaToCoverage = true; check(true); check(false)
mesh.layers.enable(4); check(true); check(false)
mesh.frustumCulled = false; check(true); check(false)
mesh.geometry = new d.BoxGeometry(); check(true); check(false)
const instanced = new d.InstancedMesh(geometry, material, 2)
instanced.castShadow = true; scene.add(instanced); check(true); check(false)
instanced.instanceMatrix.needsUpdate = true; check(true); check(false)
instanced.count = 1; check(true); check(false)
scene.remove(instanced); check(true); check(false)
// 同じフレームに物体を追加・削除しても、古い影が残らない。
const replacement = new d.Mesh(geometry, material)
replacement.castShadow = true
scene.remove(mesh); scene.add(replacement); check(true); check(false)
scene.remove(replacement); group.add(mesh); check(true); check(false)
const alternate = new d.MeshBasicMaterial()
mesh.material = [material, alternate]; check(true); check(false)
mesh.geometry.groups[0].materialIndex = 1; check(true); check(false)
mesh.geometry.groups[0].count -= 3; check(true); check(false)
mesh.geometry.addGroup(3, 3, 0); check(true); check(false)
alternate.needsUpdate = true; check(true); check(false)
mesh.material = material; check(true); check(false)
mesh.morphTargetInfluences = [0.1]; check(true); check(true)
mesh.morphTargetInfluences = undefined; check(false)
time += 1000; check(true); check(false)
assert.equal(update(scene, light, time++, 3), true)
assert.equal(update(scene, light, time++, 3), true)
assert.equal(update(scene, light, time++, 3), false)
console.log('太陽影キャッシュ検証成功 位置・表示・形状・材質・インスタンス・動的形状・定期更新')
