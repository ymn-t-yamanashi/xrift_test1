import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './vegetationMap'
      export * from './cultivatedPlants'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { getTerrainHeight } from './terrainHeight'
      export { getTerrainPlacementHeight, getTerrainPlacementGrid } from './terrainPlacement'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
// 非森林区画の境界と内部の余裕を確認する。
let boundaryChecks = 0
for (const area of d.VEGETATION_AREAS) {
  if (d.isMappedForest(area.polygon[0])) continue
  const [x, z] = area.polygon[3][0][0]
  if (x <= -139 || x >= 2639 || z <= -219 || z >= 2059) continue
  assert.ok(d.isNearNonForestVegetation(x, z, 0.5), '非森林区画の境界を見落としています')
  boundaryChecks++
}
assert.ok(boundaryChecks > 10)
assert.equal(d.isNearNonForestVegetation(-10000, -10000, 2), false)
assert.equal(d.isNearNonForestVegetation(NaN, 0), false)
assert.equal(d.isNearNonForestVegetation(0, 0, -1), false)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const plants = d.createCultivatedPlants(points, index, () => true)
const counts = { tea: 0, bamboo: 0, shrub: 0, orchard: 0 }
const grid = d.getTerrainPlacementGrid(points)
for (const plant of plants) {
  counts[plant.kind]++
  assert.ok(plant.x > grid.minX && plant.x < grid.minX + grid.cellsX * grid.stepX
    && plant.z > grid.minZ && plant.z < grid.minZ + grid.cellsZ * grid.stepZ, '地形外の植生')
  assert.equal(d.getVegetationKind(plant.x, plant.z, 0), plant.kind === 'tea' ? 'T' : plant.kind === 'bamboo' ? 'B' : plant.kind === 'orchard' ? 'O' : 'S')
  assert.ok(d.isNearNonForestVegetation(plant.x, plant.z), '専用植生の区画を検出できません')
  const p = d.getNearestRouteProjection(plant.x, plant.z, points, index)
  assert.ok(p.nearestDistance < 300 && p.nearestDistance > 5)
  assert.ok(Number.isFinite(plant.y) && Number.isFinite(plant.slope))
  assert.ok(plant.kind === 'orchard' ? plant.scale >= 0.88 && plant.scale <= 1.08 : plant.scale === 1)
}
assert.ok(counts.tea > 100 && counts.bamboo > 30 && counts.shrub > 30 && counts.orchard > 30, JSON.stringify(counts))
assert.equal(d.createCultivatedPlants(points, index, () => false).length, 0)
for (const plant of plants.filter((_, i) => i % 127 === 0)) {
  const ground = d.getTerrainHeight(plant.x, plant.z, points, index)
  const y = d.getTerrainPlacementHeight(plant.x, plant.z, points, index, ground)
  assert.ok(Math.abs(plant.y + 0.06 - y) < 1e-8)
}
for (const geometry of [d.createTeaHedgeGeometry(), d.createBambooGeometry(), d.createMappedShrubGeometry()]) {
  for (const name of ['position', 'normal', 'uv', 'color']) {
    assert.ok([...geometry.getAttribute(name).array].every(Number.isFinite), name)
  }
  assert.ok(geometry.getAttribute('position').count / 3 < 650)
  geometry.dispose()
}
const texture = d.createTeaLeafTexture()
assert.equal(texture.image.data.length, 256 * 256 * 4)
assert.ok(new Set(texture.image.data).size > 20 && texture.generateMipmaps)
texture.dispose()
const tea = d.createTeaHedgeGeometry(), teaColors = tea.getAttribute('color')
for (let i = 0; i < teaColors.count; i++) {
  assert.ok(teaColors.getY(i) > teaColors.getX(i) && teaColors.getX(i) > teaColors.getZ(i),
    '茶畝の色は緑を基調にする')
}
assert.ok(teaColors.getY(3) > teaColors.getY(0), '剪定面は畝の下部より明るくする')
const { Vector3 } = await import('../nihondaira-world/node_modules/three/build/three.module.js')
const variants = [d.createTeaSprigGeometry(), d.createTeaSprigGeometry()]
for (const geometry of variants) {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal')
  assert.equal(position.count, 88 * 24, '茶葉の三角形数')
  assert.ok([...position.array, ...normal.array].every(Number.isFinite))
  for (let i = 0; i < position.count; i += 24) {
    const root = new Vector3().fromBufferAttribute(position, i)
    for (let j = 0; j < 24; j++) {
      const vertex = new Vector3().fromBufferAttribute(position, i + j)
      assert.ok(vertex.distanceTo(root) < 0.14, '茶葉の寸法')
      assert.ok(Math.abs(vertex.x) < 1.22 && Math.abs(vertex.z) < 0.78 && vertex.y < 0.99,
        '茶葉が畝から離れすぎています')
    }
  }
}
assert.deepEqual(variants[0].getAttribute('position').array, variants[1].getAttribute('position').array)
variants.forEach(geometry => geometry.dispose())
const teaPositions = tea.getAttribute('position'), ends = new Map()
let joined = 0, maxJoinError = 0
for (const plant of plants.filter(p => p.kind === 'tea')) {
  const matrix = d.getTeaHedgeMatrix(plant)
  const c = Math.cos(plant.angle), s = Math.sin(plant.angle), half = d.TEA_HEDGE_SEGMENT_LENGTH / 2
  for (const side of [-1, 1]) {
    const x = plant.x + side * c * half, z = plant.z + side * s * half
    const key = `${Math.round(x * 10000)}:${Math.round(z * 10000)}`
    const edge = Array.from({ length: 7 }, (_, j) =>
      new Vector3().fromBufferAttribute(teaPositions, (side < 0 ? 0 : 14) + j).applyMatrix4(matrix))
    const other = ends.get(key)
    if (other && other.side !== side) {
      for (let j = 0; j < edge.length; j++) maxJoinError = Math.max(maxJoinError, edge[j].distanceTo(other.edge[j]))
      assert.equal(plant.shade, other.shade, '茶畝の隣接区間で色が変わっています')
      joined++
    } else ends.set(key, { side, edge, shade: plant.shade })
  }
}
assert.ok(joined > 5000 && maxJoinError < 1e-5, `茶畝の継ぎ目 ${joined}箇所 / ${maxJoinError}m`)
console.log(`茶畝の接合検証成功: ${joined}箇所 / 最大差 ${maxJoinError.toExponential(2)}m`)
tea.dispose()
const orchard = d.createOrchardTreeGeometry(), farOrchard = d.createOrchardTreeGeometry(true)
for (const geometry of [orchard, farOrchard]) {
  for (const name of ['position', 'normal', 'uv', 'color']) {
    assert.ok([...geometry.getAttribute(name).array].every(Number.isFinite), name)
  }
  geometry.computeBoundingBox()
}
assert.ok(farOrchard.getAttribute('position').count < orchard.getAttribute('position').count * 0.4)
assert.ok(Math.abs(orchard.boundingBox.max.y - farOrchard.boundingBox.max.y) < 0.3)
orchard.dispose(); farOrchard.dispose()
console.log(`植生図・茶畝・竹林検証成功: 茶畝${counts.tea}区間 / 竹林${counts.bamboo}群 / 低木${counts.shrub}群 / 果樹${counts.orchard}本 / 区画・接地・離隔・共有形状`)
