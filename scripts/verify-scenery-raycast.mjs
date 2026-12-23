import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './sceneryRaycast'; export { Group, Mesh, BoxGeometry, MeshBasicMaterial, Raycaster, Vector3 } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const root = new d.Group(), scenery = new d.Group()
const geometry = new d.BoxGeometry(), material = new d.MeshBasicMaterial()
const mesh = new d.Mesh(geometry, material), external = new d.Mesh(geometry, material)
root.add(scenery, external); scenery.add(mesh)
mesh.layers.enable(11); external.layers.enable(11)
root.updateMatrixWorld(true)
const ray = new d.Raycaster(new d.Vector3(0, 0, 2), new d.Vector3(0, 0, -1))
const restore = d.pruneSceneryInteractionRaycasts(scenery, [11, 14])
ray.layers.set(11)
assert.ok(ray.intersectObject(root, true).every(hit => hit.object === external))
assert.ok(ray.intersectObject(root, true).length > 0)
ray.layers.set(14)
assert.equal(ray.intersectObject(root, true).length, 0)
// 通常のレイと複数レイヤーの探索は維持する。
ray.layers.set(0); ray.layers.enable(11)
assert.ok(ray.intersectObject(root, true).some(hit => hit.object === mesh))
restore()
ray.layers.set(11)
assert.ok(ray.intersectObject(root, true).some(hit => hit.object === mesh))
geometry.dispose(); material.dispose()
console.log('景観レイ判定検証成功 操作対象レイヤーの枝刈り・通常探索・復元')
