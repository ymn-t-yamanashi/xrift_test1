import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { Raycaster, Vector3, Mesh, MeshBasicMaterial, DoubleSide } from '../nihondaira-world/node_modules/three/build/three.module.js'

const bundle = await build({ stdin: {
  contents: `export * from './horizonWoodland'; export * from './shizuokaHorizon';
    export * from './landUseTint'; export * from './roadGeometry'; export * from './routeSpatialIndex'`,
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
const crown = d.createHorizonWoodlandGeometry()
assert.ok(crown.getAttribute('position').count / 3 <= 80)
assert.ok([...crown.getAttribute('normal').array].every(Number.isFinite))
crown.dispose(); terrain.dispose(); material.dispose()
console.log(`遠景森林検証成功 ${trees.length}本 / 接地最大差${maxError.toFixed(4)}m`)
