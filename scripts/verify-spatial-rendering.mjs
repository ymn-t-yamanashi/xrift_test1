import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { Matrix4, Color, BufferGeometry, Float32BufferAttribute } from 'three'
      export * from './spatialInstances'
      export * from './spatialGeometry'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { createGuardrailGeometry } from './guardrailGeometry'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const instances = [-321, -1, 0, 159, 320].map((x) => ({
  matrix: new data.Matrix4().makeTranslation(x, 0, x), color: new data.Color('green'),
}))
const cells = data.groupSpatialInstances(instances)
assert.equal(cells.reduce((sum, cell) => sum + cell.entries.length, 0), instances.length)
assert.deepEqual(cells.flatMap((cell) => cell.entries), instances)
assert.ok(cells.some(({ key }) => key === '-1:-1'))
assert.throws(() => data.groupSpatialInstances(instances, 0), RangeError)

const source = new data.BufferGeometry()
source.setAttribute('position', new data.Float32BufferAttribute([
  -10, 0, -10, -9, 0, -10, -10, 0, -9,
  10, 2, 10, 11, 2, 10, 10, 2, 11,
], 3))
source.setIndex([0, 1, 2, 3, 4, 5])
source.computeVertexNormals()
const parts = data.partitionIndexedGeometry(source, 5)
assert.equal(parts.length, 2)
assert.deepEqual(parts.flatMap(({ geometry }) => [...geometry.getIndex().array]), [0, 1, 2, 3, 4, 5])
for (const { geometry } of parts) {
  assert.equal(geometry.getAttribute('position'), source.getAttribute('position'))
  assert.equal(geometry.getAttribute('normal'), source.getAttribute('normal'))
  const positions = geometry.getAttribute('position')
  for (const index of geometry.getIndex().array) {
    assert.ok(geometry.boundingBox.containsPoint({ x: positions.getX(index), y: positions.getY(index), z: positions.getZ(index) }))
  }
  geometry.dispose()
}
assert.throws(() => data.partitionIndexedGeometry(source, 0), RangeError)
source.addGroup(0, 3, 0)
source.addGroup(3, 3, 1)
const grouped = data.partitionIndexedGeometry(source, 100)
const byMaterial = new Map()
for (const { geometry } of grouped) {
  for (const group of geometry.groups) {
    const indices = [...geometry.getIndex().array].slice(group.start, group.start + group.count)
    byMaterial.set(group.materialIndex, [...(byMaterial.get(group.materialIndex) ?? []), ...indices])
  }
  geometry.dispose()
}
assert.deepEqual(byMaterial.get(0), [0, 1, 2])
assert.deepEqual(byMaterial.get(1), [3, 4, 5])
source.dispose()

const rails = data.createGuardrailGeometry(data.ROAD_RENDER_POINTS)
const railParts = data.partitionIndexedGeometry(rails.standard)
assert.equal(railParts.reduce((sum, part) => sum + part.geometry.getIndex().count, 0), rails.standard.getIndex().count)
assert.ok(railParts.length > 1)
railParts.forEach(({ geometry }) => geometry.dispose())
rails.standard.dispose()
rails.weathered.dispose()
console.log(`空間分割検証成功: 植生の全配置保持 / 柵${railParts.length}区画・全インデックス保持`)
