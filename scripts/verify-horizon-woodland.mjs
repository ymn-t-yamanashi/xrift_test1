import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { Raycaster, Vector3, Mesh, MeshBasicMaterial, DoubleSide } from '../nihondaira-world/node_modules/three/build/three.module.js'

const bundle = await build({ stdin: {
  contents: `export * from './horizonWoodland'; export * from './shizuokaHorizon';
    export * from './landUseTint'; export * from './roadGeometry'; export * from './routeSpatialIndex';
    export * from './terrainHeight'; export * from './terrainPlacement'; export * from './vegetationMap';
    export * from './broadleafSurface'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, trees = d.createHorizonWoodland(points)
assert.ok(trees.length > 1000 && trees.length < 10000, `遠景樹木数 ${trees.length}`)
assert.deepEqual(trees.slice(0, 10).map(t => t.matrix.elements), d.createHorizonWoodland(points).slice(0, 10).map(t => t.matrix.elements))
const bounds = d.getHorizonSeamBounds(points), index = d.createRouteSegmentIndex(points)
const terrain = d.createShizuokaHorizonGeometry(points), material = new MeshBasicMaterial({ side: DoubleSide })
const mesh = new Mesh(terrain, material), ray = new Raycaster()
let maxError = 0
trees.forEach(({ matrix }, i) => {
  const [, , , , , , , , , , , , x, y, z] = matrix.elements
  assert.ok(d.getForestLandUseCoverage(x, z) >= 0.72)
  if (i % 173 !== 0) return
  const height = d.getHorizonPlacementHeight(x, z, bounds, points, index)
  assert.ok(height !== null && Math.abs(y + 0.35 - height) < 0.001)
  ray.set(new Vector3(x, 2000, z), new Vector3(0, -1, 0))
  const hit = ray.intersectObject(mesh)[0]
  assert.ok(hit, '遠景地形に接地していません')
  maxError = Math.max(maxError, Math.abs(height - hit.point.y))
})
assert.ok(maxError < 0.02, `地形との差 ${maxError}`)
const local = d.createTerrainWoodland(points, index, [], () => true)
assert.ok(local.length > 100 && local.length < 15000, `斜面林冠数 ${local.length}`)
assert.equal(d.createTerrainWoodland(points, index, [], () => false).length, 0)
const reserved = local.slice(0, 20).map(({ matrix }) => ({ x: matrix.elements[12], z: matrix.elements[14] }))
for (const { matrix } of d.createTerrainWoodland(points, index, reserved, () => true)) {
  for (const tree of reserved) assert.ok(Math.hypot(tree.x - matrix.elements[12], tree.z - matrix.elements[14]) >= 9)
}
const occupied = new Map()
for (const { matrix } of local) {
  const x = matrix.elements[12], z = matrix.elements[14], y = matrix.elements[13]
  assert.ok(d.getForestLandUseCoverage(x, z) >= 0.72 && !d.isNearNonForestVegetation(x, z, 5))
  const ground = d.getTerrainHeight(x, z, points, index)
  assert.ok(ground.distanceToRoad > 300)
  const height = d.getTerrainPlacementHeight(x, z, points, index, ground)
  assert.ok(Math.abs(y + 0.35 - height) < 0.001)
  const cx = Math.floor(x / 9), cz = Math.floor(z / 9)
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
    for (const t of occupied.get(`${i}:${j}`) ?? []) assert.ok(Math.hypot(t.x - x, t.z - z) >= 9)
  }
  const key = `${cx}:${cz}`, cell = occupied.get(key) ?? []
  cell.push({ x, z }); occupied.set(key, cell)
}
const crown = d.createHorizonWoodlandGeometry()
assert.ok(crown.getAttribute('position').count / 3 <= 80)
assert.ok([...crown.getAttribute('normal').array].every(Number.isFinite))
const uv = crown.getAttribute('uv')
assert.equal(uv.count, crown.getAttribute('position').count)
assert.ok([...uv.array].every(Number.isFinite))
const surface = d.createThicketSurfaceTexture(), pixels = surface.image.data, size = d.BROADLEAF_SURFACE_SIZE
const center = (size / 2 * size + size / 2) * 4
assert.deepEqual([...pixels.slice(center, center + 4)], [255, 255, 255, 255], '幹の不透明な参照点')
let holes = 0, tones = new Set()
for (let i = 0; i < pixels.length; i += 4) {
  assert.equal(pixels[i], pixels[i + 1]); assert.equal(pixels[i], pixels[i + 2])
  if (pixels[i + 3] < 82) holes++
  tones.add(pixels[i])
}
assert.ok(holes > 0 && holes < size * size / 3 && tones.size > 8, '葉面の透けと濃淡')
surface.dispose()
crown.dispose(); terrain.dispose(); material.dispose()
console.log(`遠景森林検証成功 北側${trees.length}本・斜面${local.length}本 / 接地最大差${maxError.toFixed(4)}m`)
