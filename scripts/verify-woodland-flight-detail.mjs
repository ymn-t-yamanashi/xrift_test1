import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export { createHorizonWoodlandGeometry } from './horizonWoodland';
    export * from './canopyLod'; export { Color, Matrix4, MeshStandardMaterial, PerspectiveCamera } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const near = d.createHorizonWoodlandGeometry(true), far = d.createHorizonWoodlandGeometry()
const triangles = g => (g.index?.count ?? g.getAttribute('position').count) / 3
assert.ok(triangles(near) > triangles(far) * 5)
for (const g of [near, far]) {
  const p = g.getAttribute('position')
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const a = g.getAttribute(name)
    assert.equal(a.count, p.count)
    assert.ok([...a.array].every(Number.isFinite), name + ' に非有限値があります')
  }
  g.computeBoundingBox()
  assert.ok(g.boundingBox.min.y <= 0.01 && g.boundingBox.max.y >= 11)
}
assert.ok(near.boundingBox.max.y < far.boundingBox.max.y + 1.5, '近景の樹高が変わっています')
const entries = [0, 100].map((x, i) => ({
  matrix: new d.Matrix4().makeTranslation(x, 0, 0), color: new d.Color().setRGB(0.4 + i * 0.1, 0.6, 0.3),
}))
const material = new d.MeshStandardMaterial()
const lod = d.createCanopyLodCell(entries, near, far, material, undefined, undefined, undefined,
  false, 45, 1800, true, true)
lod.updateMatrixWorld(true)
const camera = new d.PerspectiveCamera()
const [closeMesh, farMesh] = lod.levels[0].object.children
const select = x => { camera.position.set(x, 8, 0); camera.updateMatrixWorld(true); lod.update(camera) }
select(0)
assert.equal(closeMesh.count, 1); assert.equal(farMesh.count, 1)
select(100)
assert.equal(closeMesh.count, 1); assert.equal(farMesh.count, 1)
const matrix = new d.Matrix4()
closeMesh.getMatrixAt(0, matrix)
matrix.premultiply(lod.matrixWorld)
assert.ok(Math.abs(matrix.elements[12] - 100) < 1e-5)
select(300)
assert.equal(lod.getCurrentLevel(), 1)
assert.equal(lod.levels[1].object.count, 2)
select(0)
assert.equal(lod.getCurrentLevel(), 0)
assert.equal(closeMesh.count, 1); assert.equal(farMesh.count, 1)
console.log(`林内飛行用樹形検証成功 近景${triangles(near)}面 / 遠景${triangles(far)}面 / 個別切替`)
d.disposeCanopyLodCell(lod); near.dispose(); far.dispose(); material.dispose()
