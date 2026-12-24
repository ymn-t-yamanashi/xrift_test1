import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { Matrix4, Color, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
      export * from './spatialInstances'
      export * from './spatialGeometry'
      export * from './sunShadow'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { createGuardrailGeometry, getGuardrailSampleIndices } from './guardrailGeometry'
      export { getGuardrailTerminalPostDistances, GUARDRAIL_BEAM_SAMPLE_SPACING_METERS } from './roadFixtures'
      export { ROUTE_LENGTH_METERS } from './route'
      export { getRoadWidthAtDistance, getRoadSurfaceWidthAtDistance, ROAD_WIDTH_PROFILE, ROAD_WIDTH_TRANSITION_HALF_LENGTH_METERS } from './constants'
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

// 地形の区画幅を変えても三角形・属性・境界が欠落しない。
const terrain = new data.BufferGeometry()
const terrainPositions = [], terrainIndices = []
for (let z = 0; z <= 40; z++) for (let x = 0; x <= 40; x++) {
  terrainPositions.push((x - 20) * 20, Math.sin(x / 4) + Math.cos(z / 4), (z - 20) * 20)
  if (x < 40 && z < 40) {
    const a = z * 41 + x
    terrainIndices.push(a, a + 41, a + 1, a + 1, a + 41, a + 42)
  }
}
terrain.setAttribute('position', new data.Float32BufferAttribute(terrainPositions, 3))
terrain.setIndex(terrainIndices)
terrain.computeVertexNormals()
for (const size of [data.MOBILE_TERRAIN_RENDER_CELL_SIZE_METERS, data.TERRAIN_RENDER_CELL_SIZE_METERS, data.RENDER_CELL_SIZE_METERS]) {
  const cells = data.partitionIndexedGeometry(terrain, size)
  const triangles = cells.flatMap(({ geometry }) => {
    assert.equal(geometry.getAttribute('position'), terrain.getAttribute('position'))
    assert.equal(geometry.getAttribute('normal'), terrain.getAttribute('normal'))
    const indices = [...geometry.getIndex().array]
    for (const id of indices) {
      const p = terrain.getAttribute('position')
      assert.ok(geometry.boundingBox.containsPoint({ x: p.getX(id), y: p.getY(id), z: p.getZ(id) }))
    }
    return indices
  })
  const faces = (indices) => Array.from({ length: indices.length / 3 }, (_, i) => indices.slice(i * 3, i * 3 + 3).join(':')).sort()
  assert.deepEqual(faces(triangles), faces(terrainIndices))
  cells.forEach(({ geometry }) => geometry.dispose())
}
assert.ok(data.TERRAIN_RENDER_CELL_SIZE_METERS > 0
  && data.TERRAIN_RENDER_CELL_SIZE_METERS <= data.RENDER_CELL_SIZE_METERS * 2)
terrain.dispose()

const camera = new data.Vector3(1200, 80, -3400)
const anchor = data.getSunShadowAnchor(camera, new data.Vector3())
assert.ok(anchor.distanceTo(camera) < 0.1)
const offset = new data.Vector3(...data.SUN_OFFSET).normalize()
assert.ok(data.getSunShadowAnchor(anchor.clone().addScaledVector(offset, 0.01), new data.Vector3()).distanceTo(anchor) < 1e-8)
const right = new data.Vector3(0, 1, 0).cross(offset).normalize()
const aligned = data.getSunShadowAnchor(anchor.clone().addScaledVector(right, 0.01), new data.Vector3())
assert.ok(aligned.distanceTo(anchor) < 1e-8)
const moved = data.getSunShadowAnchor(camera.clone().addScaledVector(right, 1000), new data.Vector3())
assert.ok(moved.distanceTo(anchor) > 999)

const rails = data.createGuardrailGeometry(data.ROAD_RENDER_POINTS)
const boundary = data.ROAD_WIDTH_PROFILE[1].fromDistanceMeters
const halfTransition = data.ROAD_WIDTH_TRANSITION_HALF_LENGTH_METERS
assert.equal(data.getRoadWidthAtDistance(boundary - halfTransition), 6)
assert.equal(data.getRoadWidthAtDistance(boundary), 6.5)
assert.equal(data.getRoadWidthAtDistance(boundary + halfTransition), 7)
let previousWidth = 6
for (let step = 1; step <= halfTransition * 20; step += 1) {
  const distance = boundary - halfTransition + step / 10
  const width = data.getRoadWidthAtDistance(distance)
  assert.ok(width >= previousWidth - 1e-10 && width - previousWidth <= 0.0038, '幅員移行が不連続です')
  assert.ok(Math.abs(data.getRoadSurfaceWidthAtDistance(distance) - width - 1) < 1e-10)
  previousWidth = width
}
const pointIndices = new Map(data.ROAD_RENDER_POINTS.map((point, index) => [point.distanceMeters, index]))
for (const distance of [boundary - halfTransition, boundary, boundary + halfTransition]) {
  assert.ok(pointIndices.has(distance), `幅員移行の描画点がありません: ${distance}m`)
}
let terminalCount = 0
for (const side of [-1, 1]) {
  const samples = new Set(data.getGuardrailSampleIndices(data.ROAD_RENDER_POINTS, side, data.GUARDRAIL_BEAM_SAMPLE_SPACING_METERS))
  for (const distance of data.getGuardrailTerminalPostDistances(data.ROUTE_LENGTH_METERS, side)) {
    const index = pointIndices.get(distance)
    assert.notEqual(index, undefined, `終端支柱の描画点がありません: ${side} / ${distance}m`)
    assert.ok(samples.has(index), `終端支柱の梁断面がありません: ${side} / ${distance}m`)
    terminalCount += 1
  }
}
const railParts = data.partitionIndexedGeometry(rails.standard)
assert.equal(railParts.reduce((sum, part) => sum + part.geometry.getIndex().count, 0), rails.standard.getIndex().count)
assert.ok(railParts.length > 1)
railParts.forEach(({ geometry }) => geometry.dispose())
rails.standard.dispose()
rails.weathered.dispose()
console.log(`空間分割検証成功: 植生の全配置保持 / 柵${railParts.length}区画・全インデックス保持 / 終端支柱${terminalCount}箇所`)
