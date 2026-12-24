import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { contents: `export * from './geometryVisibility'; export * from 'three'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { createGeometryVisibility, createMultiViewFrustum, ArrayCamera, BoxGeometry, Group, Mesh, PerspectiveCamera, Box3, Vector3, Matrix4 } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const group = new Group()
const cell = (x, z) => {
  const geometry = new BoxGeometry(2, 2, 2)
  geometry.translate(x, 0, z)
  geometry.computeBoundingBox()
  const mesh = new Mesh(geometry)
  group.add(mesh)
  return mesh
}
const ahead = cell(0, -10), behind = cell(0, 10), side = cell(50, -10)
const camera = new PerspectiveCamera(60, 1, 0.1, 100)
camera.updateMatrixWorld()
group.updateMatrixWorld()
const visibility = createGeometryVisibility()
visibility.update(group, camera, false)
assert.equal(ahead.visible, true)
assert.equal(behind.visible, false)
assert.equal(side.visible, false)
const stereoFrustum = createMultiViewFrustum()
const leftView = new PerspectiveCamera(40, 1, 0.1, 100), rightView = new PerspectiveCamera(40, 1, 0.1, 100)
leftView.lookAt(-10, 0, -10); rightView.lookAt(10, 0, -10)
leftView.updateMatrixWorld(); rightView.updateMatrixWorld()
stereoFrustum.update(new ArrayCamera([leftView, rightView]), new Matrix4())
assert.equal(stereoFrustum.intersects(new Box3(new Vector3(-11, -1, -11), new Vector3(-9, 1, -9))), true,
  '左目に見えるセルをGPU常駐対象にする')
assert.equal(stereoFrustum.intersects(new Box3(new Vector3(9, -1, -11), new Vector3(11, 1, -9))), true,
  '右目に見えるセルをGPU常駐対象にする')
assert.equal(stereoFrustum.intersects(new Box3(new Vector3(-1, -1, -11), new Vector3(1, 1, -9))), false,
  '両目から見えないセルを除外する')
stereoFrustum.update(new ArrayCamera([]), new Matrix4())
assert.equal(stereoFrustum.intersects(new Box3(new Vector3(-1, -1, -11), new Vector3(1, 1, -9))), true,
  'XRの視点が未準備ならセルを安全に残す')
camera.rotation.y = Math.PI
camera.updateMatrixWorld()
visibility.update(group, camera, false)
assert.equal(behind.visible, true)
assert.equal(ahead.visible, false)
group.position.set(50, 0, 0)
group.updateMatrixWorld()
camera.rotation.y = 0
camera.position.x = 50
camera.updateMatrixWorld()
visibility.update(group, camera, false)
assert.equal(ahead.visible, true)
assert.equal(side.visible, false)
visibility.update(group, camera, true)
assert.ok(group.children.every(child => child.visible))
const simplified = ahead.geometry.clone()
const full = ahead.geometry
const lod = createGeometryVisibility(new Map([[full, simplified]]))
camera.position.z = 200
camera.updateMatrixWorld()
lod.update(group, camera, false)
assert.equal(ahead.geometry, simplified)
camera.position.z = 0
camera.updateMatrixWorld()
lod.update(group, camera, false)
assert.equal(ahead.geometry, full)
camera.position.z = 200
camera.updateMatrixWorld()
lod.update(group, camera, true)
assert.equal(ahead.geometry, full)
const farEye = new PerspectiveCamera(), nearEye = new PerspectiveCamera()
farEye.position.z = 200
farEye.updateMatrixWorld()
nearEye.updateMatrixWorld()
const stereo = new ArrayCamera([farEye, nearEye])
lod.update(group, stereo, true)
assert.equal(ahead.geometry, full)
nearEye.position.z = 200
nearEye.updateMatrixWorld()
lod.update(group, stereo, true)
assert.equal(ahead.geometry, simplified)
lod.update(group, camera, true)
assert.equal(ahead.geometry, full)
camera.position.z = 0
camera.updateMatrixWorld()
const unbounded = new Mesh()
unbounded.geometry.boundingBox = null
group.add(unbounded)
visibility.update(group, camera, false)
assert.equal(unbounded.visible, true)
assert.ok(new Box3(new Vector3(-1, -1, -11), new Vector3(1, 1, -9)).equals(ahead.geometry.boundingBox))
group.children.forEach(child => child.geometry.dispose())
simplified.dispose()
console.log('地形の境界箱・視野変更・親座標・VR検証成功')
