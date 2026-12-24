import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../nihondaira-world/node_modules/three/build/three.module.js'

const bundle = await build({
  stdin: {
    contents: `export * from './distantForestCanopy'
      export * from './shizuokaHorizon'
      export * from './shizuokaSurroundings'
      export * from './terrainGeometry'
      export * from './landUseTint'
      export * from './vegetationMap'
      export * from './vegetationGroundTint'
      export * from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS } from './roadGeometry'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, route = d.createRouteSegmentIndex(points)
const surfaces = [
  [d.createTerrainGeometry(points).terrain, 1],
  [d.createShizuokaHorizonGeometry(points), 4],
  [d.createShizuokaSurroundings(points), 4],
]
const material = new MeshBasicMaterial({ side: DoubleSide })
const ray = new Raycaster()
let total = 0, checked = 0
let mappedForest = 0, mappedOther = 0
for (let x = -120; x < 2630; x += 17) for (let z = -200; z < 2050; z += 17) {
  const kind = d.getVegetationKind(x, z, 12)
  if (kind === 'F' || kind === 'C') {
    assert.ok(d.getVegetationForestCoverage(x, z, 0) > 0.95)
    mappedForest++
  } else if (kind && kind !== 'X') {
    assert.ok(d.getVegetationForestCoverage(x, z, 1) < 0.05,
      `植生図の非森林区分と不一致: ${x}, ${z}, ${kind}, ${d.getVegetationForestCoverage(x, z, 1)}`)
    mappedOther++
  }
}
assert.ok(mappedForest > 10 && mappedOther > 10, '植生図の森林・非森林の照合が不足しています')
assert.equal(d.getVegetationForestCoverage(-1000, -1000, 0.7), 0.7)
for (const [surface, subdivisions] of surfaces) {
  const canopy = d.createDistantForestCanopy(surface, points, subdivisions)
  const p = canopy.getAttribute('position'), f = canopy.getIndex()
  assert.ok(f.count > 1000, '森林区分に林冠が必要です')
  assert.ok([...p.array].every(Number.isFinite))
  const mesh = new Mesh(surface, material)
  for (let i = 0; i < f.count; i += 3) {
    const a = f.getX(i), b = f.getX(i + 1), c = f.getX(i + 2)
    const normalY = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a))
      - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))
    assert.ok(normalY > 0, '林冠の面が裏返っています')
  }
  for (let i = 0; i < f.count; i += Math.max(3, Math.floor(f.count / 36 / 3) * 3)) {
    const a = f.getX(i), x = p.getX(a), y = p.getY(a), z = p.getZ(a)
    ray.set(new Vector3(x, 2000, z), new Vector3(0, -1, 0))
    const hit = ray.intersectObject(mesh)[0]
    assert.ok(hit, '林冠の下に地形がありません')
    const height = y - hit.point.y
    assert.ok(height >= 0.015 && height <= 10.5, `林冠高が範囲外です: ${height}`)
    if (height > 0.03) {
      assert.ok(d.getDistantForestCoverage(x, z) >= 0.55, '森林区分外に林冠があります')
      assert.ok(d.getNearestRouteProjection(x, z, points, route).nearestDistance >= 299.99)
    }
    checked++
  }
  total += f.count / 3
  canopy.dispose(); surface.dispose()
}
assert.throws(() => d.createDistantForestCanopy(surfaces[0][0], points, 0), RangeError)
assert.throws(() => d.createDistantForestCanopy(surfaces[0][0], points, 1, false, -1), RangeError)
const terrain = d.createTerrainGeometry(points, true).distant
const near = d.createDistantForestCanopy(terrain, points, 1, false, 25)
const nearPosition = near.getAttribute('position')
let nearSamples = 0
for (let i = 0; i < nearPosition.count; i++) {
  const distance = d.getNearestRouteProjection(nearPosition.getX(i), nearPosition.getZ(i), points, route).nearestDistance
  if (distance > 35 && distance < 250) nearSamples++
}
assert.ok(nearSamples > 0, '道路上空から見える近傍の林冠を保持')
near.dispose(); terrain.dispose()
material.dispose()
console.log(`遠景林冠検証成功: ${total}面 / 地表との照合${checked}点`)
