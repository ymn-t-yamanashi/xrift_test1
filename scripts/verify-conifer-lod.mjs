import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: { contents: `
  export { createDistantConiferCanopyGeometry } from './forestGeometry'
  export { createDetailedConiferCanopyGeometry } from './coniferDetail'
  export * from './canopyLod'
  export { Matrix4, Vector3, PerspectiveCamera, MeshStandardMaterial } from 'three'
`, resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
  bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const detail = d.createDetailedConiferCanopyGeometry()
const medium = d.createDetailedConiferCanopyGeometry(true)
const far = d.createDistantConiferCanopyGeometry()
const triangles = g => (g.index?.count ?? g.getAttribute('position').count) / 3
assert.ok(triangles(medium) < triangles(detail) * 0.5 && triangles(far) < triangles(medium) * 0.3)
for (const g of [detail, medium, far]) {
  g.computeBoundingBox()
  for (const name of ['position', 'normal', 'uv']) assert.ok([...g.getAttribute(name).array].every(Number.isFinite))
}
assert.ok(Math.abs(detail.boundingBox.max.y - medium.boundingBox.max.y) < 0.02)
assert.ok(Math.abs(detail.boundingBox.min.y - medium.boundingBox.min.y) < 0.4)
const material = new d.MeshStandardMaterial()
const lod = d.createCanopyLodCell([{ matrix: new d.Matrix4() }], medium, far, material,
  detail, material, material, true, d.CANOPY_LOD_DISTANCE_METERS, undefined, true, true)
lod.updateMatrixWorld(true)
const camera = new d.PerspectiveCamera()
const visibleGeometry = x => {
  camera.position.set(x, 2.6, 0)
  camera.updateMatrixWorld(true)
  lod.update(camera)
  const visible = []
  lod.traverseVisible(object => { if (object.isInstancedMesh && object.count) visible.push(object.geometry) })
  return visible
}
assert.deepEqual(visibleGeometry(0), [detail])
assert.deepEqual(visibleGeometry(30), [medium])
assert.deepEqual(visibleGeometry(100), [far])
assert.deepEqual(visibleGeometry(0), [detail])
const world = await readFile(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
assert.ok(world.includes('nearGeometry={mediumConiferGeometry}') && world.includes('detailedGeometry={canopyGeometry}'))
d.disposeCanopyLodCell(lod)
for (const g of [detail, medium, far]) g.dispose()
material.dispose()
console.log(`針葉樹の距離別描画検証成功: ${[detail, medium, far].map(triangles).join(' / ')}三角形`)
