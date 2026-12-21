import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './woodland'
      export { isOuterCanopyCovered } from './aerialCanopy'
      export { getWoodlandLandUseWeight } from './landUseTint'
      export { getVegetationKind, isMappedForest, isNearNonForestVegetation } from './vegetationMap'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export * from './routeSpatialIndex'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = data.ROAD_RENDER_POINTS
const index = data.createRouteSegmentIndex(points)
const trees = data.createWoodlandTrees(points, index, [], () => true)
assert.deepEqual(trees, data.createWoodlandTrees(points, index, [], () => true), '配置が再現できません')
assert.ok(trees.length > 150 && trees.length < 450, `画像未照合域の樹木数が範囲外です ${trees.length}`)
// 植生図の区画内では森林だけを使い、区画外は土地利用で判定する。
for (const tree of trees) {
  assert.equal(data.isNearNonForestVegetation(tree.x, tree.z, tree.scale * 0.6), false, '非森林区画に樹冠が入っています')
  const mapped = data.getVegetationKind(tree.x, tree.z)
  if (mapped !== null) {
    assert.ok(data.isMappedForest(mapped), '森林以外に林内樹木があります')
    assert.equal(tree.species, mapped === 'C' ? 'conifer' : 'broadleaf')
  } else {
    assert.ok(data.getWoodlandLandUseWeight(tree.x, tree.z) > 0.1)
  }
}
assert.ok(trees.some((t) => t.species === 'conifer') && trees.some((t) => t.species === 'broadleaf'))
const occupied = new Map(), cell = data.WOODLAND_MIN_SPACING
const sections = new Set(), sides = new Set()
for (const tree of trees) {
  const projection = data.getNearestRouteProjection(tree.x, tree.z, points, index)
  assert.equal(data.isOuterCanopyCovered(projection.nearestDistanceMeters, projection.signedLateralDistance), false,
    '画像照合域に推定樹木が重複しています')
  assert.ok(projection.nearestDistance >= 27 && projection.nearestDistance <= 65, '道路との距離が範囲外です')
  const section = data.WOODLAND_SECTIONS.findIndex(({ from, to }) =>
    projection.nearestDistanceMeters >= from - 120 && projection.nearestDistanceMeters <= to + 120)
  assert.ok(section >= 0, '対象区間から外れています')
  sections.add(section)
  sides.add(Math.sign(projection.signedLateralDistance))
  const x = Math.floor(tree.x / cell), z = Math.floor(tree.z / cell)
  for (let i = x - 1; i <= x + 1; i += 1) for (let j = z - 1; j <= z + 1; j += 1) {
    for (const other of occupied.get(`${i}:${j}`) ?? []) {
      assert.ok(Math.hypot(tree.x - other.x, tree.z - other.z) >= cell, '樹木の間隔が不足しています')
    }
  }
  const key = `${x}:${z}`, entries = occupied.get(key) ?? []
  entries.push(tree)
  occupied.set(key, entries)
}
assert.equal(sections.size, data.WOODLAND_SECTIONS.length)
assert.equal(sides.size, 2)
assert.equal(data.createWoodlandTrees(points, index, [], () => false).length, 0)
const excluded = trees.slice(0, 20)
const withExisting = data.createWoodlandTrees(points, index, excluded, () => true)
for (const tree of withExisting) for (const other of excluded) {
  assert.ok(Math.hypot(tree.x - other.x, tree.z - other.z) >= cell, '既存樹木と重なっています')
}
console.log(`林内配置検証成功: ${trees.length}本 / 両側・区間・離隔・再現性`)
