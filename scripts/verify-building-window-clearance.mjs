import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './buildingWindowClearance'; export * from './mappedBuildings';
    export { createBuildingGlassMaterial } from './buildingGlass';
    export { createTerrainGeometry } from './terrainGeometry';
    export { BufferGeometry, Float32BufferAttribute } from 'three';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex';
    export { getTerrainHeight } from './terrainHeight'; export { getTerrainPlacementHeight } from './terrainPlacement'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const glassMaterial = d.createBuildingGlassMaterial()
const shader = { fragmentShader: '#include <opaque_fragment>' }
glassMaterial.onBeforeCompile(shader)
assert.ok(shader.fragmentShader.includes('inverseTransformDirection(reflect(-windowEye, normal), viewMatrix)'))
assert.ok(shader.fragmentShader.includes('windowPane * windowFresnel'))
assert.ok(shader.fragmentShader.includes('#include <opaque_fragment>'))
glassMaterial.dispose()
const clear = d.isBuildingWindowClear
const args = [[0, 0], [1, 0], [0, -1], 1]
assert.equal(clear(...args, () => 0, () => false), true)
assert.equal(clear(...args, () => 0.95, () => false), false)
assert.equal(clear(...args, () => NaN, () => false), false)
assert.equal(clear(...args, () => 0, strip => {
  assert.equal(strip.length, 4)
  assert.ok(strip[2][1] < -0.64 && strip[3][1] < -0.64)
  return true
}), false)
assert.equal(clear([0, 0], [0, 0], [0, 1], 1, () => 0, () => false), false)
const recess = d.getBuildingWindowRecess(2, 3, 10)
assert.equal(recess.wall[0][2], 0)
assert.equal(recess.rim[0][2], -0.085)
assert.equal(recess.pane[0][2], -0.04)
assert.ok(recess.rim[0][1] < recess.pane[0][1] && recess.rim[2][1] > recess.pane[2][1])
const triangle = [{ x: -1, z: -1, y: 0 }, { x: 2, z: -1, y: 0 }, { x: 0.5, z: -0.06, y: 10 }]
assert.equal(d.getWindowTriangleMaximum(triangle, [0, 0], [1, 0], [0, -1], 0.12), 10)
assert.equal(d.getWindowTriangleMaximum(triangle, [5, 0], [6, 0], [0, -1], 0.12), -Infinity)
const clipped = d.getWindowTriangleMaximum(
  [{ x: -1, z: -1, y: 0 }, { x: 2, z: -1, y: 3 }, { x: 0.5, z: 1, y: 1.5 }],
  [0, 0], [1, 0], [0, -1], 0.12)
assert.ok(Math.abs(clipped - 2) < 1e-8, '窓台境界の交点を評価できません')
const testSurface = new d.BufferGeometry()
testSurface.setAttribute('position', new d.Float32BufferAttribute([-12, 0, -12, 4, 0, -12, -4, 8, 4], 3))
testSurface.setIndex([0, 1, 2])
const testIndex = d.createWindowTerrainIndex([testSurface], [{ minX: -6, maxX: -2, minZ: -5, maxZ: -1 }])
const testMax = d.getRenderedWindowTerrainMaximum(testIndex, [-5, -3], [-3, -3], [0, -1])
assert.ok(Number.isFinite(testMax) && testMax > 0, '負座標と区画境界をまたぐ三角形を検出できません')
assert.equal(d.getRenderedWindowTerrainMaximum(testIndex, [50, 50], [51, 50], [0, 1]), Infinity)
testSurface.dispose()

const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const ground = (x, z) => d.getTerrainPlacementHeight(x, z, points, index, d.getTerrainHeight(x, z, points, index))
const sites = d.getMappedBuildingSites().map(site => {
  let highest = -Infinity
  for (let i = 0; i < site.outline.length; i++) {
    const a = site.outline[i], b = site.outline[(i + 1) % site.outline.length]
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4))
    for (let j = 0; j <= n; j++) highest = Math.max(highest, ground(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n))
  }
  return { ...site, base: d.getMappedBuildingBaseHeight(site, highest, points, index) }
})
const area = poly => poly.reduce((sum, a, i) => {
  const b = poly[(i + 1) % poly.length]; return sum + a[0] * b[1] - b[0] * a[1]
}, 0)
const inside = (p, poly) => {
  let result = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) result = !result
  }
  return result
}
const crosses = (a, b, c, e) => {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return cross(a, b, c) * cross(a, b, e) < 0 && cross(c, e, a) * cross(c, e, b) < 0
}
const overlaps = (a, b) => a.some(p => inside(p, b)) || b.some(p => inside(p, a))
  || a.some((p, i) => b.some((q, j) => crosses(p, a[(i + 1) % a.length], q, b[(j + 1) % b.length])))
const verifyRendered = budget => {
const terrain = d.createTerrainGeometry(points, true, budget)
const surfaces = [terrain.terrain, ...(terrain.distant ? [terrain.distant] : []), terrain.drainage]
const terrainIndex = d.createWindowTerrainIndex(surfaces, sites.map(site => site.bounds))
const { body, glass } = d.createMappedBuildingGeometry(points, index, surfaces)
const p = glass.getAttribute('position')
let windows = 0, nearWindows = 0, mediumWindows = 0
for (let i = 0; i + 3 < p.count; i += 4) {
  if (Math.abs(p.getY(i + 1) - p.getY(i)) > 0.001
    || Math.abs(p.getY(i + 2) - p.getY(i) - 1.26) > 0.001) continue
  windows++
  const a = [p.getX(i), p.getZ(i)], b = [p.getX(i + 1), p.getZ(i + 1)]
  const center = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const roadDistance = d.getNearestRouteProjection(center[0], center[1], points, index).nearestDistance
  if (roadDistance <= 35) nearWindows++
  let owner, distance = Infinity, normal
  for (const site of sites) {
    if (center[0] < site.bounds.minX - 0.1 || center[0] > site.bounds.maxX + 0.1
      || center[1] < site.bounds.minZ - 0.1 || center[1] > site.bounds.maxZ + 0.1) continue
    for (let j = 0; j < site.outline.length; j++) {
      const v = site.outline[j], w = site.outline[(j + 1) % site.outline.length]
      const dx = w[0] - v[0], dz = w[1] - v[1], len = Math.hypot(dx, dz)
      if (!len) continue
      const t = Math.max(0, Math.min(1, ((center[0] - v[0]) * dx + (center[1] - v[1]) * dz) / len ** 2))
      const sign = Math.sign(area(site.outline)), n = [dz / len * sign, -dx / len * sign]
      const ex = center[0] - v[0] - t * dx, ez = center[1] - v[1] - t * dz
      const dist = Math.hypot(ex - n[0] * 0.025, ez - n[1] * 0.025)
      if (dist < distance) {
        distance = dist; owner = site
        normal = n
      }
    }
  }
  assert.ok(owner && distance < 0.04, '窓に対応する外壁がありません')
  if (roadDistance <= d.BUILDING_WINDOW_DETAIL_ROAD_DISTANCE) {
    mediumWindows++
    assert.ok(i + 43 < p.count, '窓の見込み面が不足しています')
    const depth = (a, b) => (p.getX(b) - p.getX(a)) * normal[0] + (p.getZ(b) - p.getZ(a)) * normal[1]
    // 最初の外側面と次の見込み面で、壁・外枠・ガラスの奥行きを照合する。
    assert.ok(Math.abs(depth(i + 12, i + 14) - 0.085) < 0.002, '外枠の突出量が不正です')
    assert.ok(Math.abs(depth(i + 16, i + 18) + 0.045) < 0.002, 'ガラスの見込みが不正です')
  }
  const wallLeft = [a[0] - normal[0] * 0.025, a[1] - normal[1] * 0.025]
  const wallRight = [b[0] - normal[0] * 0.025, b[1] - normal[1] * 0.025]
  const terrainMax = d.getRenderedWindowTerrainMaximum(terrainIndex, wallLeft, wallRight, normal)
  assert.ok(p.getY(i) - 0.015 - terrainMax >= 0.119, '窓台と地形三角形の余裕が不足しています')
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / length * 0.08, uz = (b[1] - a[1]) / length * 0.08
  const nx = normal[0], nz = normal[1]
  const strip = [[a[0] - ux, a[1] - uz], [b[0] + ux, b[1] + uz],
    [b[0] + ux + nx * 0.60, b[1] + uz + nz * 0.60], [a[0] - ux + nx * 0.60, a[1] - uz + nz * 0.60]]
  for (const neighbor of sites) {
    if (neighbor === owner || neighbor.base > p.getY(i + 2) + 0.1 || neighbor.base + neighbor.heightMeters + 2 < p.getY(i) - 0.1) continue
    if (center[0] < neighbor.bounds.minX - 2 || center[0] > neighbor.bounds.maxX + 2
      || center[1] < neighbor.bounds.minZ - 2 || center[1] > neighbor.bounds.maxZ + 2) continue
    assert.ok(!overlaps(strip, neighbor.outline), JSON.stringify({ message: '窓の前に隣接建物があります',
      owner: owner.id, neighbor: neighbor.id, distance, center, sill: p.getY(i), neighborBase: neighbor.base,
      neighborHeight: neighbor.heightMeters, outline: neighbor.outline, strip }))
  }
  for (let j = 0; j <= 4; j++) {
    const x = p.getX(i) + (p.getX(i + 1) - p.getX(i)) * j / 4
    const z = p.getZ(i) + (p.getZ(i + 1) - p.getZ(i)) * j / 4
    assert.ok(p.getY(i) - ground(x, z) >= 0.11, '窓枠が地表に埋まっています')
  }
}
assert.ok(windows > 20, '実際の建物の窓を検証できませんでした')
body.dispose(); glass.dispose()
for (const surface of surfaces) surface.dispose()
console.log(`建物窓検証成功: ${windows}窓 / 道路35m以内${nearWindows}窓・60m以内${mediumWindows}窓 / ${budget ? '省メモリ' : '通常'} / 描画地表・隣接判定`)
}
verifyRendered(true)
verifyRendered(false)
