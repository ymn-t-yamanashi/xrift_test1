import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './distantForestCanopy'; export * from './shizuokaHorizon';
    export * from './shizuokaSurroundings'; export * from './spatialGeometry';
    export * from './routeSpatialIndex'; export { ROAD_RENDER_POINTS } from './roadGeometry';
    export { Mesh, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, route = d.createRouteSegmentIndex(points)
const material = new d.MeshBasicMaterial({ side: d.DoubleSide })
const ray = new d.Raycaster(new d.Vector3(), new d.Vector3(0, -1, 0))
for (const surface of [d.createShizuokaHorizonGeometry(points), d.createShizuokaSurroundings(points)]) {
  const full = d.createDistantForestCanopy(surface, points)
  const adaptive = d.createDistantForestCanopy(surface, points, 4, true)
  const fullCount = full.index.count / 3, adaptiveCount = adaptive.index.count / 3
  assert.ok(adaptiveCount < fullCount * 0.8, '遠景の面数が十分に減っていません')
  const cells = d.partitionIndexedGeometry(adaptive, 480)
  const meshes = cells.map(({ geometry }) => new d.Mesh(geometry, material))
  const p = full.getAttribute('position'), index = full.getIndex()
  let near = 0, far = 0, sum = 0, max = 0
  for (let i = 0; i < index.count; i += 3 * Math.max(1, Math.floor(index.count / 1200))) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const x = ids.reduce((s, j) => s + p.getX(j), 0) / 3
    const y = ids.reduce((s, j) => s + p.getY(j), 0) / 3
    const z = ids.reduce((s, j) => s + p.getZ(j), 0) / 3
    ray.ray.origin.set(x, 2000, z)
    const candidates = meshes.filter(({ geometry: { boundingBox: b } }) => x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z)
    const hits = candidates.flatMap(mesh => ray.intersectObject(mesh))
    assert.ok(hits.length, '林冠に穴があります')
    const error = Math.abs(y - hits[0].point.y)
    const distance = d.getNearestRouteProjection(x, z, points, route).nearestDistance
    if (distance < 700) { near++; assert.ok(error < 0.025, '道路近傍の林冠が変わっています') }
    else { far++; sum += error * error; max = Math.max(max, error) }
  }
  assert.ok(far > 50 && Math.sqrt(sum / far) < 0.8 && max < 3.5, '遠景林冠の高さ差が大きすぎます')
  console.log(`林冠分割 ${fullCount}→${adaptiveCount}面 / 近景${near}点 / 遠景${far}点 / RMSE ${Math.sqrt(sum / far).toFixed(3)}m / 最大 ${max.toFixed(3)}m`)
  cells.forEach(({ geometry }) => geometry.dispose()); full.dispose(); adaptive.dispose(); surface.dispose()
}
material.dispose()
