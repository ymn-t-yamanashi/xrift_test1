import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './forestInfill'
      export { getForestLandUseCoverage } from './landUseTint'
      export { getVegetationKind, isMappedForest, isNearNonForestVegetation } from './vegetationMap'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { getTerrainHeight } from './terrainHeight'
      export { getTerrainPlacementHeight } from './terrainPlacement'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const trees = d.createForestInfill(points, index, [])
assert.ok(trees.some((t) => t.near) && trees.some((t) => !t.near))
assert.ok(trees.length > 1000 && trees.length < 30000, `遠景樹木数が不正です ${trees.length}`)
const occupied = new Map()
for (const tree of trees) {
  const width = tree.scale[0]
  assert.equal(d.isNearNonForestVegetation(tree.x, tree.z, width * 0.6), false, '非森林区画に樹冠が入っています')
  const mapped = d.getVegetationKind(tree.x, tree.z)
  if (mapped === null) assert.ok(d.getForestLandUseCoverage(tree.x, tree.z) >= 0.72)
  else {
    assert.ok(d.isMappedForest(mapped))
    assert.equal(tree.species, mapped === 'C' ? 'conifer' : 'broadleaf')
  }
  const p = d.getNearestRouteProjection(tree.x, tree.z, points, index)
  assert.ok(p.nearestDistance >= d.FOREST_INFILL_MIN_DISTANCE && p.nearestDistance <= d.FOREST_INFILL_MAX_DISTANCE)
  const cx = Math.floor(tree.x / 6), cz = Math.floor(tree.z / 6)
  for (let a = cx - 1; a <= cx + 1; a++) for (let b = cz - 1; b <= cz + 1; b++) {
    for (const other of occupied.get(`${a}:${b}`) ?? []) assert.ok(Math.hypot(tree.x - other.x, tree.z - other.z) >= 6 - 1e-8)
  }
  const key = `${cx}:${cz}`
  if (!occupied.has(key)) occupied.set(key, [])
  occupied.get(key).push(tree)
}
for (const tree of trees.filter((_, i) => i % 101 === 0)) {
  const ground = d.getTerrainHeight(tree.x, tree.z, points, index)
  const expected = d.getTerrainPlacementHeight(tree.x, tree.z, points, index, ground)
  assert.ok(Math.abs(tree.y - expected) < 1e-8, '遠景樹木の根元が地形から離れています')
}
for (const species of ['broadleaf', 'conifer']) {
  assert.ok(trees.some((t) => t.species === species))
  const geometry = d.createDistantWoodlandGeometry(species)
  for (const name of ['position', 'normal', 'color', 'uv']) {
    assert.ok([...geometry.getAttribute(name).array].every(Number.isFinite), name)
  }
  assert.ok(geometry.getAttribute('position').count / 3 < 250, '遠景樹木の三角形数が過大です')
  geometry.dispose()
}
const variants = Array.from({ length: d.DISTANT_BROADLEAF_VARIANT_COUNT }, (_, i) => d.createDistantWoodlandGeometry('broadleaf', i))
const base = variants[0].getAttribute('position')
const counts = Array(d.DISTANT_BROADLEAF_VARIANT_COUNT).fill(0)
for (const tree of trees.filter(t => !t.near && t.species === 'broadleaf')) {
  const variant = d.getDistantBroadleafVariant(tree.x, tree.z)
  assert.equal(variant, d.getDistantBroadleafVariant(tree.x, tree.z))
  counts[variant]++
}
assert.ok(counts.every(n => n > 0.22 * counts.reduce((a, b) => a + b, 0)), '樹形の分布が偏っています')
for (const geometry of variants.slice(1)) {
  const position = geometry.getAttribute('position')
  assert.equal(position.count, base.count, '樹形の違いで三角形数が増えています')
  let squared = 0
  for (let i = 0; i < position.count; i++) {
    squared += (position.getX(i) - base.getX(i)) ** 2 + (position.getY(i) - base.getY(i)) ** 2
      + (position.getZ(i) - base.getZ(i)) ** 2
  }
  assert.ok(Math.sqrt(squared / position.count) > 0.08, '樹形の差が小さすぎます')
  geometry.computeBoundingBox(); variants[0].computeBoundingBox()
  for (const axis of ['x', 'y', 'z']) {
    assert.ok(Math.abs(geometry.boundingBox.min[axis] - variants[0].boundingBox.min[axis]) < 0.4)
    assert.ok(Math.abs(geometry.boundingBox.max[axis] - variants[0].boundingBox.max[axis]) < 0.4)
  }
}
variants.forEach(g => g.dispose())
const texture = d.createDistantWoodlandTexture()
assert.equal(texture.image.data.length, 128 * 128 * 4)
const shades = new Set()
for (let i = 0; i < texture.image.data.length; i += 4) {
  shades.add(texture.image.data[i])
  assert.equal(texture.image.data[i + 3], 255)
}
assert.ok(shades.size > 20, '遠景樹冠の色差が不足しています')
texture.dispose()
const nearTexture = d.createNearWoodlandTexture(), repeatTexture = d.createNearWoodlandTexture()
assert.equal(nearTexture.image.data.length, 128 * 128 * 4)
assert.deepEqual(nearTexture.image.data, repeatTexture.image.data, '葉模様が再現できません')
assert.equal(nearTexture.wrapS, nearTexture.wrapT)
assert.ok(nearTexture.generateMipmaps)
const leafShades = new Set(), data = nearTexture.image.data
for (let i = 0; i < data.length; i += 4) {
  leafShades.add(data[i])
  assert.equal(data[i + 3], 255)
}
assert.ok(leafShades.size > 40, '近景の葉の明暗が不足しています')
nearTexture.dispose(); repeatTexture.dispose()
console.log(`遠景樹林検証成功: ${trees.length}本 / 森林区分・道路離隔・樹木間隔・接地・共有形状`)
