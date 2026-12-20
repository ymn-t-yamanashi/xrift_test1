import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { ROAD_RENDER_POINTS, getRoadCorridorNormal } from './roadGeometry'
      export { createRoadGeometry } from './roadMesh'
      export { appendTerrainShoulder } from './terrainShoulder'
      export { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
      export { getRoadCrossfallHeight } from './roadCrossfall'
      export { getTerrainHeight } from './terrainHeight'
      export { createRouteSegmentIndex } from './routeSpatialIndex'
      export { TUNNEL } from './route'
      export { createTunnelWalkwayData } from './tunnelCover'
      export { getRoadRenderPointAtDistance } from './roadGeometry'
      export { Mesh, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute, Raycaster, Vector3, DoubleSide } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const material = new d.MeshBasicMaterial({ side: d.DoubleSide })
const down = new d.Vector3(0, -1, 0)
const walkwayData = d.createTunnelWalkwayData(station => {
  const p = d.getRoadRenderPointAtDistance(station, points)
  return { point: p, normal: { x: -Math.cos(p.heading), z: Math.sin(p.heading) } }
})
const walkwayGeometry = new d.BufferGeometry()
walkwayGeometry.setAttribute('position', new d.Float32BufferAttribute(walkwayData.positions, 3))
walkwayGeometry.setIndex(walkwayData.indices)
const walkway = new d.Mesh(walkwayGeometry, material)
walkway.updateMatrixWorld()
const outerHeight = (x, z) => d.getTerrainHeight(x, z, points, index).height
let checks = 0, smallestGap = Infinity, largestGap = 0
let nextStation = 1
for (let i = 3; i < points.length - 3; i++) {
  const p = points[i]
  if (p.distanceMeters < nextStation) continue
  nextStation += 10
  // 山頂交差部の特殊舗装面は専用検証で確認する。
  if (p.distanceMeters > 6625 && p.distanceMeters < 6675) continue
  const local = points.slice(Math.max(0, i - 40), Math.min(points.length, i + 41))
  const normal = d.getRoadCorridorNormal(points, i)
  const half = d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
  const roadGeometry = d.createRoadGeometry(local)
  const road = new d.Mesh(roadGeometry, material)
  road.updateMatrixWorld()
  for (const side of [-1, 1]) {
    const vertices = [], indices = [], channel = [], uvs = new Map()
    d.appendTerrainShoulder(local, side, outerHeight, vertices, indices, channel, uvs)
    const geometry = new d.BufferGeometry()
    geometry.setAttribute('position', new d.Float32BufferAttribute(vertices, 3))
    geometry.setIndex([...indices, ...channel])
    const shoulder = new d.Mesh(geometry, material)
    shoulder.updateMatrixWorld()
    // 舗装端から4cm内側で、実際の三角形同士の上下関係を調べる。
    const offset = (half - 0.04) * side
    const ray = new d.Raycaster(new d.Vector3(p.x + normal.x * offset, p.y + 20, p.z + normal.z * offset), down)
    const surface = p.distanceMeters > d.TUNNEL.fromMeters && p.distanceMeters < d.TUNNEL.toMeters ? walkway : shoulder
    let roadHit = ray.intersectObject(road)[0], shoulderHit = ray.intersectObject(surface)[0]
    if (!roadHit || !shoulderHit) {
      // 断面の共有辺上の丸め誤差を避け、進行方向へ1mmずらして再確認する。
      for (const shift of [0.001, -0.001]) {
        ray.ray.origin.x += -normal.z * shift
        ray.ray.origin.z += normal.x * shift
        roadHit = ray.intersectObject(road)[0]; shoulderHit = ray.intersectObject(surface)[0]
        if (roadHit && shoulderHit) break
      }
    }
    assert.ok(roadHit && shoulderHit, `舗装と路肩が重なりません ${p.distanceMeters}m / ${side} / road=${!!roadHit} shoulder=${!!shoulderHit}`)
    const gap = roadHit.point.y - shoulderHit.point.y
    assert.ok(gap >= 0.003 && gap <= 0.04, `路肩が舗装へ侵入、または接続が離れています ${p.distanceMeters}m / ${side} / ${gap}m`)
    smallestGap = Math.min(smallestGap, gap); largestGap = Math.max(largestGap, gap); checks++
    geometry.dispose()
  }
  roadGeometry.dispose()
}
material.dispose()
walkwayGeometry.dispose()
assert.ok(checks > 1300)
// 全断面を基準に、間引いた内端・舗装端・地形端の誤差を検査する。
const counts = []
for (const side of [-1, 1]) {
  const vertices = [], indices = [], channel = []
  const samples = d.appendTerrainShoulder(points, side, outerHeight, vertices, indices, channel, new Map())
  assert.equal(samples[0], 0)
  assert.equal(samples.at(-1), points.length - 1)
  assert.ok(samples.length < points.length * 0.8, '路肩の描画断面が十分に整理されていません')
  counts.push(samples.length)
  let segment = 0
  for (let i = 0; i < points.length; i++) {
    while (segment < samples.length - 2 && samples[segment + 1] < i) segment++
    const a = samples[segment], b = samples[segment + 1]
    assert.ok(points[b].distanceMeters - points[a].distanceMeters <= 1.000001)
    const t = (points[i].distanceMeters - points[a].distanceMeters) / (points[b].distanceMeters - points[a].distanceMeters)
    const p = points[i], edge = d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
    const n = d.getRoadCorridorNormal(points, i), outer = n
    const ox = p.x + outer.x * (edge + 3) * side, oz = p.z + outer.z * (edge + 3) * side
    const expected = [
      p.x + n.x * (edge - 0.15) * side, p.y - 0.01 + d.getRoadCrossfallHeight((edge - 0.15) * side, p.distanceMeters), p.z + n.z * (edge - 0.15) * side,
      p.x + n.x * edge * side, p.y + d.ROAD_SURFACE_Y_OFFSET_METERS + d.getRoadCrossfallHeight(edge * side, p.distanceMeters) - 0.005, p.z + n.z * edge * side,
      ox, outerHeight(ox, oz) + 0.01, oz,
    ]
    for (let axis = 0; axis < 9; axis++) {
      const interpolated = vertices[segment * 9 + axis] * (1 - t) + vertices[(segment + 1) * 9 + axis] * t
      assert.ok(Math.abs(expected[axis] - interpolated) <= 0.001001, `路肩の間引き誤差 ${p.distanceMeters}m / ${axis}`)
    }
  }
}
console.log(`舗装・路肩接続検証成功: ${checks}点 / 舗装面下 ${(smallestGap * 1000).toFixed(1)}〜${(largestGap * 1000).toFixed(1)}mm`)
console.log(`路肩描画断面: ${points.length * 2}→${counts[0] + counts[1]} / 各軸1mm以内`)
