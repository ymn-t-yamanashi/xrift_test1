import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { Raycaster, Vector3, Mesh, MeshBasicMaterial, DoubleSide } from '../nihondaira-world/node_modules/three/build/three.module.js'

const bundle = await build({
  stdin: {
    contents: `export * from './shizuokaSurroundings'
      export * from './horizonWoodland'
      export * from './landUseTint'
      export * from './shizuokaHorizon'
      export * from './shizuokaHorizonData'
      export * from './shizuokaCoastData'
      export * from './terrainPlacement'
      export * from './terrainHeight'
      export * from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS } from './roadGeometry'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const grid = d.getTerrainPlacementGrid(points), bounds = d.getHorizonSeamBounds(points)
const east = grid.minX + grid.cellsX * grid.stepX, south = grid.minZ + grid.cellsZ * grid.stepZ
const geometry = d.createShizuokaSurroundings(points)
const coast = d.COAST_VERTICES, coastFaces = d.COAST_INDICES, edges = new Map()
assert.ok(coast.length > 1000 && coastFaces.length > 3000 && coastFaces.length % 3 === 0)
for (let i = 0; i < coastFaces.length; i += 3) {
  const [a, b, c] = coastFaces.slice(i, i + 3)
  assert.ok([a, b, c].every(n => n * 3 + 2 < coast.length))
  const area = (coast[b * 3 + 1] - coast[a * 3 + 1]) * (coast[c * 3] - coast[a * 3])
    - (coast[b * 3] - coast[a * 3]) * (coast[c * 3 + 1] - coast[a * 3 + 1])
  assert.ok(area > 0, '海岸面が裏返っています')
  for (const [p, q] of [[a, b], [b, c], [c, a]]) {
    const key = p < q ? `${p}:${q}` : `${q}:${p}`
    edges.set(key, (edges.get(key) ?? 0) + 1)
  }
}
let shoreline = 0
for (const [key, count] of edges) {
  assert.ok(count <= 2, '海岸面の辺が重複しています')
  if (count !== 1) continue
  const ends = key.split(':').map(Number).map(i => [...coast.slice(i * 3, i * 3 + 3)])
  if (ends.every(([x, z]) => Math.abs(z - d.COAST_START_Z) < 0.01 || Math.abs(x + 620) < 0.01
    || Math.abs(x - 3120) < 0.01 || Math.abs(z - 3230) < 0.01)) continue
  assert.ok(ends.every(([x, z, h]) => Math.abs(z - d.COAST_START_Z) < 0.01 || Math.abs(z - 3230) < 0.01
    || Math.abs(x + 620) < 0.01 || Math.abs(x - 3120) < 0.01 || Math.abs(h + 0.78) < 0.001),
    '海岸面に海面へ接続しない境界があります')
  shoreline++
}
assert.ok(shoreline > 100, '海岸線が不足しています')
for (let i = 0; i < coast.length; i += 3) {
  const [x, z, h] = coast.slice(i, i + 3)
  assert.ok(Number.isFinite(h) && x >= -620 && x <= 3120 && z >= d.COAST_START_Z && z <= 3230)
  if (Math.abs(z - d.COAST_START_Z) < 0.001) {
    const expected = d.getHorizonGroundHeight(Math.min(x, 3119.999), z)
    assert.ok(expected !== null && Math.abs(h - expected) < 0.001, '海岸地形の北端が接続していません')
  }
}
const p = geometry.getAttribute('position'), faces = geometry.getIndex()
assert.ok(p.count > 20000 && faces.count > 60000)
assert.ok([...p.array].every(Number.isFinite))
let seam = 0, northern = 0, southern = 0, side = 0
for (let i = 0; i < p.count; i++) {
  const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
  if (Math.abs(z - bounds.z) < 0.001 && (x <= grid.minX + 0.001 || x >= east - 0.001)) {
    const expected = d.getHorizonVertexHeight(x, bounds.z, bounds, points, index)
    assert.ok(Math.abs(y - expected) < 0.02, '北側地形との接続に段差があります')
    northern++
  }
  if ((Math.abs(x - grid.minX) < 0.001 || Math.abs(x - east) < 0.001) && z >= bounds.z - 0.001 && z <= south + 0.001
    || Math.abs(z - south) < 0.001 && x >= grid.minX - 0.001 && x <= east + 0.001) {
    const expected = d.getTerrainHeight(x, z, points, index).height
    assert.ok(Math.abs(y - expected) < 0.02, '道路周辺地形との接続に段差があります')
    seam++
  }
  if (z > south + 200 && x > grid.minX && x < east && y > -70) southern++
  if ((x < grid.minX - 100 || x > east + 100) && z > bounds.z + 200 && z < south && y > -70) side++
}
assert.ok(seam > 1000 && northern > 40 && southern > 1000 && side > 1000)
for (let i = 0; i < faces.count; i += 3) {
  const [a, b, c] = [faces.getX(i), faces.getX(i + 1), faces.getX(i + 2)]
  const normalY = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a))
    - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))
  assert.ok(normalY > 0, '周辺地形の面が裏返っています')
}
for (const [x, z] of [[1000, 2430], [1800, 2230], [-420, 830], [2920, 1230]]) {
  assert.ok(d.getHorizonGroundHeight(x, z) !== null, '周辺の公開標高が欠損しています')
}
assert.ok(d.HORIZON_HEIGHTS.includes(-32768), '公開標高の欠損値を保持してください')
const trees = d.createSurroundingWoodland(geometry, points)
assert.ok(trees.length > 1000 && trees.length < 10000)
assert.ok(trees.some(t => t.matrix.elements[14] > south))
assert.ok(trees.some(t => t.matrix.elements[12] < grid.minX))
assert.ok(trees.some(t => t.matrix.elements[12] > east))
const material = new MeshBasicMaterial({ side: DoubleSide }), mesh = new Mesh(geometry, material)
const ray = new Raycaster()
for (const [i, tree] of trees.entries()) {
  const [, , , , , , , , , , , , x, y, z] = tree.matrix.elements
  assert.ok(d.getForestLandUseCoverage(x, z) >= 0.72)
  if (i % 137 !== 0) continue
  ray.set(new Vector3(x, 2000, z), new Vector3(0, -1, 0))
  const hit = ray.intersectObject(mesh)[0]
  assert.ok(hit && Math.abs(hit.point.y - y - 0.35) < 0.02, '林冠の根元が地形から離れています')
}
material.dispose()
geometry.dispose()
console.log(`周辺地形検証成功: 接続${seam}点 / 北側${northern}点 / 南側${southern}点 / 東西${side}点 / 林冠${trees.length}本`)
