import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
const bundle = await build({ stdin: {
  contents: "export * from './staticMeshGroup'; export { Group, Mesh, Matrix4 } from 'three'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const { cacheStaticMeshGroup, cacheStaticSubtree, Group, Mesh, Matrix4 } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const root = new Group(), group = new Group(), a = new Mesh(), b = new Mesh()
root.add(group); group.add(a, b); a.position.set(3, 4, 5); b.rotation.y = 0.6
const restore = cacheStaticMeshGroup(group)
root.position.x = 10
root.updateWorldMatrix(true, true)
root.position.x = 0
root.updateMatrixWorld(true)
assert.equal(a.matrixWorld.elements[12], 3, '外部の行列更新後も子を再計算')
for (const scale of [1, 0.5, 2]) {
  root.position.set(12 * scale, 2, -4); root.scale.setScalar(scale); root.rotation.y = scale
  root.updateMatrixWorld(true)
  for (const child of [a, b]) {
    const expected = new Matrix4().multiplyMatrices(root.matrixWorld, group.matrix).multiply(child.matrix)
    assert.deepEqual(child.matrixWorld.elements, expected.elements)
  }
  const saved = a.matrixWorld.clone()
  root.updateMatrixWorld(true); assert.deepEqual(a.matrixWorld.elements, saved.elements)
}
restore(); assert.equal(group.matrixAutoUpdate, true); assert.equal(a.matrixAutoUpdate, true)
for (const cache of [cacheStaticMeshGroup, cacheStaticSubtree]) {
  const parent = new Group(), fixed = new Group(), manual = new Mesh(), moved = new Mesh(), replacement = new Mesh()
  parent.add(fixed); fixed.add(manual, moved)
  manual.matrixAutoUpdate = false; manual.matrix.makeTranslation(7, 0, 0)
  fixed.matrixAutoUpdate = false; fixed.matrix.makeTranslation(2, 0, 0)
  const release = cache(fixed)
  parent.updateMatrixWorld(true)
  assert.equal(manual.matrixWorld.elements[12], 9, '手動行列を保持')
  parent.add(moved); fixed.add(replacement)
  parent.updateMatrixWorld(true)
  replacement.position.x = 4; parent.updateMatrixWorld(true)
  assert.equal(replacement.matrixWorld.elements[12], 6, '子の変更後は通常更新')
  release(); release()
  assert.equal(manual.matrixAutoUpdate, false); assert.equal(moved.matrixAutoUpdate, true)
  assert.equal(fixed.matrixAutoUpdate, false)
}
{
  const root = new Group(), group = new Group(), child = new Mesh(), nested = new Mesh()
  root.add(group); group.add(child); child.position.x = 3
  const release = cacheStaticMeshGroup(group)
  root.updateMatrixWorld(true)
  child.add(nested); nested.position.x = 2
  root.updateMatrixWorld(true)
  assert.equal(nested.matrixWorld.elements[12], 5, '子孫追加後は通常更新に戻る')
  assert.equal(child.matrixAutoUpdate, true)
  release()
}
console.log('固定区画行列検証成功: 移動・回転・拡縮・再描画')
