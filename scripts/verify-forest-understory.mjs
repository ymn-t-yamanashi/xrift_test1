import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './forestUnderstory'
      export { Matrix4, Color, Vector3, PerspectiveCamera, MeshStandardMaterial } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const near = d.createFernGeometry(), far = d.createFernGeometry(true)
const grass = d.createForestGrassGeometry(), distantGrass = d.createForestGrassGeometry(true)
const triangles = (g) => g.getAttribute('position').count / 3
assert.ok(triangles(near) > triangles(far) && triangles(near) <= 450 && triangles(far) <= 140)
assert.ok(triangles(grass) > triangles(distantGrass) && triangles(grass) <= 100 && triangles(distantGrass) <= 30)
for (const geometry of [grass, distantGrass]) {
  for (const name of ['position', 'normal', 'color']) assert.ok(geometry.getAttribute(name).array.every(Number.isFinite))
  geometry.computeBoundingBox()
  assert.ok(geometry.boundingBox.min.y >= -0.181 && geometry.boundingBox.max.y <= 0.341)
  assert.ok(geometry.boundingBox.max.x < 0.6 && geometry.boundingBox.min.x > -0.6)
}
for (const geometry of [near, far]) {
  for (const name of ['position', 'normal', 'color']) {
    const attribute = geometry.getAttribute(name)
    assert.equal(attribute.count, geometry.getAttribute('position').count)
    assert.ok(attribute.array.every(Number.isFinite))
  }
  geometry.computeBoundingBox()
  assert.ok(geometry.boundingBox.min.y >= 0 && geometry.boundingBox.max.y < 0.55)
  assert.ok(geometry.boundingBox.max.x < 0.8 && geometry.boundingBox.min.x > -0.8)
}
const trees = Array.from({ length: 100 }, (_, i) => ({ x: i * 5, z: Math.sin(i) * 8 }))
const ground = (x, z) => x < 20 ? null : 10 + x * 0.01 + z * 0.02
const plants = d.createForestUnderstory(trees, ground)
assert.deepEqual(plants, d.createForestUnderstory(trees, ground))
assert.ok(plants.length > 80 && plants.length < 400)
for (const p of plants) {
  assert.ok(p.x >= 20 && p.scale >= 0.68 && p.scale <= 1.23 && p.shade >= 0.78 && p.shade <= 1)
  assert.ok(Math.abs(p.y - (ground(p.x, p.z) - 0.035)) < 1e-8)
}
assert.equal(d.createForestUnderstory(trees, () => null).length, 0)
const patches = d.createForestGrassPatches(trees, ground)
assert.deepEqual(patches, d.createForestGrassPatches(trees, ground))
assert.ok(patches.length > 200 && patches.length <= 500)
assert.equal(d.createForestGrassPatches(trees, () => null).length, 0)
for (const p of patches) {
  assert.ok(p.x >= 20 && p.scale >= 0.75 && p.scale <= 1.30 && p.shade >= 0.75 && p.shade <= 1)
  assert.ok(Math.abs(p.y - (ground(p.x, p.z) - 0.035)) < 1e-8)
}
const entries = [0, 8, 16].map((x) => ({
  matrix: new d.Matrix4().makeTranslation(x, 10, 20), color: new d.Color(0.8, 0.8, 0.8),
}))
const material = new d.MeshStandardMaterial()
const lod = d.createUnderstoryLodCell(entries, near, far, material)
lod.updateMatrixWorld(true)
for (const { object } of lod.levels.slice(0, 2)) {
  assert.equal(object.count, entries.length)
  assert.equal(object.castShadow, false)
  for (let i = 0; i < entries.length; i += 1) {
    const actual = new d.Matrix4()
    object.getMatrixAt(i, actual)
    actual.premultiply(lod.matrixWorld)
    assert.ok(actual.elements.every((value, j) => Math.abs(value - entries[i].matrix.elements[j]) < 1e-5))
  }
}
const camera = new d.PerspectiveCamera()
const select = (distance) => {
  camera.position.copy(lod.position).add(new d.Vector3(distance, 0, 0))
  camera.updateMatrixWorld(true)
  lod.update(camera)
  return lod.getCurrentLevel()
}
assert.equal(select(0), 0)
assert.equal(select(lod.levels[1].distance + 1), 1)
assert.equal(select(lod.levels[2].distance + 1), 2)
assert.equal(select(0), 0)
assert.throws(() => d.createUnderstoryLodCell([], near, far, material), RangeError)
d.disposeUnderstoryLodCell(lod)
for (const resource of [near, far, grass, distantGrass, material]) resource.dispose()
console.log(`林床検証成功: シダ${plants.length}株・草${patches.length}群 / シダ${triangles(near)}→${triangles(far)}・草${triangles(grass)}→${triangles(distantGrass)}三角形`)
