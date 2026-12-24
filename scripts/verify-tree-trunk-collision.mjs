import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import RAPIER from '../nihondaira-world/node_modules/@dimforge/rapier3d-compat/rapier.cjs'

const bundle = await build({ stdin: {
  contents: `export * from './treeTrunkCollision'; export { Matrix4, Quaternion, Vector3 } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const compose = (x, y, z, scale = [1, 1, 1], angle = 0) => new d.Matrix4().compose(
  new d.Vector3(x, y, z), new d.Quaternion().setFromAxisAngle(new d.Vector3(0, 1, 0), angle), new d.Vector3(...scale))
const trees = [
  { matrix: compose(0, 0, 0, [3, 3, 3], 0.7), kind: 'tree' },
  { matrix: compose(20, 5, 0, [4, 4, 3], 1.2), kind: 'distant' },
  { matrix: compose(130, 2, 0, [1.1, 1.1, 1.1], 0.4), kind: 'woodland' },
]
assert.throws(() => d.createTreeTrunkColliders(trees, 0), RangeError)
assert.equal(d.createTreeTrunkColliders(trees).length, 2)
assert.equal(d.createTreeTrunkColliders(trees, 512).reduce((n, cell) => n + cell.args[1].length, 0),
  d.createTreeTrunkColliders(trees).reduce((n, cell) => n + cell.args[1].length, 0), '区画幅を変えても衝突面を保持')
await RAPIER.init()
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
try {
  for (const { args: [vertices, indices] } of d.createTreeTrunkColliders(trees)) {
    assert.ok([...vertices].every(Number.isFinite))
    assert.ok([...indices].every(i => i < vertices.length / 3))
    world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices))
  }
  world.step()
  for (const [x, y] of [[0, 1.5], [20, 7], [130, 4]]) {
    const hit = world.castRay(new RAPIER.Ray({ x: x - 5, y, z: 0 }, { x: 1, y: 0, z: 0 }), 10, true)
    assert.ok(hit && hit.timeOfImpact > 3 && hit.timeOfImpact < 5, '幹の衝突面が位置と一致しません')
  }
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-2, 1.5, 0))
  const capsule = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.3), body)
  const controller = world.createCharacterController(0.02)
  world.step()
  controller.computeColliderMovement(capsule, { x: 4, y: 0, z: 0 })
  assert.ok(controller.computedMovement().x > 0.5 && controller.computedMovement().x < 2, '樹幹を通り抜けています')
  controller.computeColliderMovement(capsule, { x: 0, y: 0, z: 4 })
  assert.ok(controller.computedMovement().z > 3.9, '樹幹以外に衝突しています')
  console.log('樹幹衝突検証成功 3形状・回転拡縮・カプセル通過阻止')
} finally { world.free() }
