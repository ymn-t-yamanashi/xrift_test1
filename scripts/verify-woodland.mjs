import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './woodland'
      export { getWoodlandLandUseWeight } from './landUseTint'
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
assert.ok(trees.length > 750 && trees.length < 1000, `奥行きの樹木数が範囲外です ${trees.length}`)
// 土地利用で森林の密度を保ち、農用地などの中心への追加を抑える。
const weights = trees.map((tree) => data.getWoodlandLandUseWeight(tree.x, tree.z))
assert.ok(weights.filter((weight) => weight >= 0.8).length > 650, '森林側の奥行きが不足しています')
assert.ok(weights.filter((weight) => weight < 0.3).length < 40, '農地等に追加した樹木が多すぎます')
assert.ok(trees.some((t) => t.species === 'conifer') && trees.some((t) => t.species === 'broadleaf'))
const occupied = new Map(), cell = data.WOODLAND_MIN_SPACING
const sections = new Set(), sides = new Set()
for (const tree of trees) {
  const projection = data.getNearestRouteProjection(tree.x, tree.z, points, index)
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
