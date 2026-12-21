import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './coniferDetail'
    export * from './vegetationMap'
    export * from './aerialCanopy'
    export * from './canopyLod'
    export { Matrix4, PerspectiveCamera, MeshStandardMaterial } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const pine = d.createPineCanopyGeometry(), medium = d.createPineCanopyGeometry(true)
const far = d.createDistantPineCanopyGeometry(), conifer = d.createDetailedConiferCanopyGeometry()
const triangles = g => (g.index?.count ?? g.attributes.position.count) / 3
for (const g of [pine, medium, far, conifer]) {
  g.computeBoundingBox()
  for (const name of ['position', 'normal', 'uv', 'color'])
    assert.ok([...g.getAttribute(name).array].every(Number.isFinite))
}
assert.ok(pine.boundingBox.min.y > 1.7 && conifer.boundingBox.min.y < 0.6)
assert.ok(Math.abs(pine.boundingBox.max.y - far.boundingBox.max.y) < 0.1)
assert.ok(Math.abs(pine.boundingBox.min.y - medium.boundingBox.min.y) < 0.1)
assert.ok(triangles(pine) > triangles(medium) && triangles(medium) > triangles(far))
assert.ok(triangles(pine) < triangles(conifer))
const needleColors = pine.getAttribute('color')
let needleVertices = 0
for (let i = 0; i < needleColors.count; i++)
  if (Math.abs(needleColors.getX(i) - 0.45) < 0.001 && Math.abs(needleColors.getY(i) - 0.62) < 0.001) needleVertices++
assert.ok(needleVertices >= 600 && needleVertices % 3 === 0, '近景の二葉の針')
const material = new d.MeshStandardMaterial()
const lod = d.createCanopyLodCell([{ matrix: new d.Matrix4() }], medium, far, material, pine, material,
  material, true, d.CANOPY_LOD_DISTANCE_METERS, undefined, true, true)
lod.updateMatrixWorld(true)
const camera = new d.PerspectiveCamera()
const visible = x => {
  camera.position.set(x, 2.6, 0)
  camera.updateMatrixWorld(true)
  lod.update(camera)
  const meshes = []
  lod.traverseVisible(o => { if (o.isInstancedMesh && o.count) meshes.push(o.geometry) })
  return meshes
}
assert.deepEqual(visible(0), [pine])
assert.deepEqual(visible(30), [medium])
assert.deepEqual(visible(100), [far])
assert.deepEqual(visible(0), [pine])
const mapped = d.createAerialCanopyTrees(() => true).filter(t => d.getForestCommunity(t.x, t.z) === 'pine')
assert.ok(mapped.length > 30 && mapped.every(t => t.species === 'conifer'))
const world = await readFile(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
assert.ok(world.includes('instances={treeInstances.pineCanopies}') && world.includes('instances={nearInfillInstances.pine}')
  && world.includes('instances={distantInstances.pine}'))
d.disposeCanopyLodCell(lod)
for (const g of [pine, medium, far, conifer]) g.dispose()
material.dispose()
console.log(`アカマツ樹冠検証成功: 植生図対応${mapped.length}候補 / ${[pine, medium, far].map(triangles).join(' / ')}三角形`)
