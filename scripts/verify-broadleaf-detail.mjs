import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './broadleafDetail'
      export * from './forestGeometry'
      export * from './canopyLod'
      export { Matrix4, Vector3, Color, MeshStandardMaterial, PerspectiveCamera } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const detailed = d.createDetailedBroadleafCanopyGeometry()
const medium = d.createMediumBroadleafCanopyGeometry()
const near = d.createBroadleafCanopyGeometry()
const far = d.createDistantBroadleafCanopyGeometry()
const triangles = (g) => (g.index?.count ?? g.getAttribute('position').count) / 3
assert.ok(triangles(detailed) > triangles(near) * 2 && triangles(detailed) < 6500)
assert.ok(triangles(medium) > triangles(far) && triangles(medium) < 1200)
const repeatMedium = d.createMediumBroadleafCanopyGeometry()
assert.deepEqual(medium.getAttribute('position').array, repeatMedium.getAttribute('position').array)
repeatMedium.dispose()
for (const g of [detailed, medium, near, far]) {
  const position = g.getAttribute('position')
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const attr = g.getAttribute(name)
    assert.equal(attr.count, position.count)
    assert.ok(attr.array.every(Number.isFinite))
  }
  g.computeBoundingBox()
}
assert.ok(detailed.boundingBox.max.y < 4.1 && detailed.boundingBox.min.y > 1.2)
assert.ok(detailed.boundingBox.max.x < 1.6 && detailed.boundingBox.min.x > -1.6)
assert.ok(medium.boundingBox.max.y < 4.1 && medium.boundingBox.min.y > 1.2)
assert.ok(medium.boundingBox.max.x < 1.6 && medium.boundingBox.min.x > -1.6)
const entries = [0, 12, 25].map((x, i) => ({
  matrix: new d.Matrix4().makeTranslation(x, 10 + i, 20),
  color: new d.Color().setHSL(0.3, 0.4, 0.4 + i * 0.1),
}))
const material = new d.MeshStandardMaterial()
const detailMaterial = new d.MeshStandardMaterial({ alphaTest: 0.42, side: 2 })
const lod = d.createCanopyLodCell(entries, near, far, material, detailed, detailMaterial)
lod.updateMatrixWorld(true)
assert.equal(lod.levels.length, 3)
const [detailMesh, localNear] = lod.levels[0].object.children
assert.equal(detailMesh.material, detailMaterial)
assert.equal(localNear.material, material)
assert.equal(lod.levels[1].object.material, material)
for (const { object } of lod.levels.slice(1)) {
  assert.equal(object.count, entries.length)
  entries.forEach(({ matrix, color }, i) => {
    const actual = new d.Matrix4()
    object.getMatrixAt(i, actual)
    actual.premultiply(lod.matrixWorld)
    assert.ok(actual.elements.every((v, n) => Math.abs(v - matrix.elements[n]) < 1e-5))
    const actualColor = new d.Color()
    object.getColorAt(i, actualColor)
    assert.ok(Math.abs(actualColor.r - color.r) < 1e-6)
  })
}
const camera = new d.PerspectiveCamera()
const select = (distance) => {
  camera.position.copy(lod.position).add(new d.Vector3(distance, 0, 0))
  camera.updateMatrixWorld(true)
  lod.update(camera)
  return lod.getCurrentLevel()
}
assert.equal(select(0), 0)
camera.position.set(0, 12.6, 20)
camera.updateMatrixWorld(true)
lod.update(camera)
assert.equal(detailMesh.count, 2)
assert.equal(localNear.count, 1)
const seen = new Set()
for (const mesh of [detailMesh, localNear]) {
  for (let i = 0; i < mesh.count; i++) {
    const actual = new d.Matrix4()
    mesh.getMatrixAt(i, actual)
    actual.premultiply(lod.matrixWorld)
    const index = entries.findIndex(({ matrix }) => actual.elements.every((v, n) => Math.abs(v - matrix.elements[n]) < 1e-5))
    assert.ok(index >= 0 && !seen.has(index))
    seen.add(index)
    const color = new d.Color()
    mesh.getColorAt(i, color)
    assert.ok(Math.abs(color.r - entries[index].color.r) < 1e-6)
  }
}
assert.equal(seen.size, entries.length)
assert.equal(select(lod.levels[1].distance + 1), 1)
assert.equal(select(lod.levels[2].distance + 1), 2)
assert.equal(select(0), 0)
d.disposeCanopyLodCell(lod)
for (const resource of [detailed, medium, near, far, material, detailMaterial]) resource.dispose()
console.log(`広葉樹の細枝・葉検証成功: 詳細${triangles(detailed)}・枝葉${triangles(medium)}・遠景${triangles(far)}三角形 / 3段階の配置・色・切替保持`)
