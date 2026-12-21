import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './farmland'
      export * from './farmlandData'
      export * from './cultivatedPlants'
      export { getVegetationKind } from './vegetationMap'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { createRouteSegmentIndex } from './routeSpatialIndex'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
// 面の表向きと頂点法線が一致する。両面材質では裏面の法線が反転する。
const hedge = d.createTeaHedgeGeometry()
const pos = hedge.getAttribute('position'), normal = hedge.getAttribute('normal'), indices = hedge.getIndex()
for (let i = 0; i < indices.count; i += 3) {
  const [a, b, c] = [0, 1, 2].map(j => indices.getX(i + j))
  const u = [pos.getX(b) - pos.getX(a), pos.getY(b) - pos.getY(a), pos.getZ(b) - pos.getZ(a)]
  const v = [pos.getX(c) - pos.getX(a), pos.getY(c) - pos.getY(a), pos.getZ(c) - pos.getZ(a)]
  const cross = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
  assert.ok(cross[0]*normal.getX(a) + cross[1]*normal.getY(a) + cross[2]*normal.getZ(a) > 0,
    '茶畝の面の向きと法線が逆です')
}
hedge.dispose()
const rectangle = [[0, 0], [20, 0], [20, 8], [0, 8]]
assert.ok(Math.abs(Math.sin(d.getFarmlandParcelAxis(rectangle))) < 1e-8)
assert.ok(Math.abs(Math.cos(d.getFarmlandParcelAxis(rectangle.map(([x, z]) => [z, x])))) < 1e-8)
const hole = [[8, 2], [12, 2], [12, 6], [8, 6]]
assert.equal(d.isInsideFarmlandParcel([rectangle, hole], 2, 2, 0.5), true)
assert.equal(d.isInsideFarmlandParcel([rectangle, hole], 5, 2), false)
assert.equal(d.isInsideFarmlandParcel([rectangle, hole], 3.8, 2, 0.5), false)

const fields = d.FARMLAND_POLYGONS.filter(([kind]) => kind === 200).map(([, rings]) => {
  const xs = rings[0].map(p => p[0] / 2), zs = rings[0].map(p => p[1] / 2)
  return { rings, angle: d.getFarmlandParcelAxis(rings[0]),
    minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
})
const points = d.ROAD_RENDER_POINTS
const plants = d.createCultivatedPlants(points, d.createRouteSegmentIndex(points), () => true)
const tea = plants.filter(p => p.kind === 'tea')
let supported = 0
for (const p of tea) {
  assert.ok(p.teaEndHeights?.every(Number.isFinite))
  if (d.getFarmlandInfluence(p.x, p.z) <= 0.5) continue
  const field = fields.find(f => p.x >= f.minX && p.x <= f.maxX && p.z >= f.minZ && p.z <= f.maxZ
    && d.isInsideFarmlandParcel(f.rings, p.x, p.z, 2.18 - 1e-8)
    && Math.abs(Math.sin(p.angle - f.angle)) < 1e-8)
  assert.ok(field, '農地区画内の茶畝が境界または区画方向に合いません')
  assert.equal(d.getVegetationKind(p.x, p.z, 2.18 - 1e-8), 'T')
  supported++
}
assert.ok(supported > 1000)
console.log(`茶畝区画検証成功: 全${tea.length}区間 / 農地区画に沿う${supported}区間`)
