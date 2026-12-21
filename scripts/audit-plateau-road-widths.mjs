import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

// 公開道路区域の横断幅を調べる。区域幅から車道幅や待避所の存在は確定できない。
const bundle = await build({ stdin: {
  contents: `
    export { PLATEAU_ROAD_AREAS } from './plateauRoadAreaData'
    export { ROAD_CENTERLINE_POINTS } from './route'
    export { getRouteNormal } from './roadGeometry'
    export { getRoadSurfaceWidthAtDistance, getCensusRoadWidthAtDistance, ROAD_SHOULDER_WIDTH_PER_SIDE_METERS } from './constants'
  `,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const { PLATEAU_ROAD_AREAS: areas, ROAD_CENTERLINE_POINTS: points, getRouteNormal, getRoadSurfaceWidthAtDistance,
  getCensusRoadWidthAtDistance, ROAD_SHOULDER_WIDTH_PER_SIDE_METERS } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)

const sectionIntervals = (x, z, normal, rings) => {
  const crossings = []
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length]
      const ax = a[0] - x, az = a[1] - z, bx = b[0] - x, bz = b[1] - z
      const av = ax * -normal.z + az * normal.x, bv = bx * -normal.z + bz * normal.x
      if ((av > 0) === (bv > 0)) continue
      const t = -av / (bv - av)
      crossings.push((ax + t * (bx - ax)) * normal.x + (az + t * (bz - az)) * normal.z)
    }
  }
  crossings.sort((a, b) => a - b)
  const intervals = []
  for (let i = 1; i < crossings.length; i += 2) intervals.push([crossings[i - 1], crossings[i]])
  return intervals
}
const mergeIntervals = (intervals) => {
  const merged = []
  for (const [a, b] of intervals.sort((l, r) => l[0] - r[0])) {
    const previous = merged.at(-1)
    if (previous && a <= previous[1] + 0.001) previous[1] = Math.max(previous[1], b)
    else merged.push([a, b])
  }
  return merged
}
assert.deepEqual(mergeIntervals([[2, 4], [-3, 0], [0, 2], [6, 7]]), [[-3, 4], [6, 7]])
assert.deepEqual(sectionIntervals(0, 0, { x: 1, z: 0 }, [
  [[-4, -2], [4, -2], [4, 2], [-4, 2]],
  [[-1, -1], [1, -1], [1, 1], [-1, 1]],
]), [[-4, -1], [1, 4]])

const boxes = areas.map(({ rings }) => {
  const xs = rings[0].map(p => p[0]), zs = rings[0].map(p => p[1])
  return { rings, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
})
const rows = []
for (let i = 0; i < points.length; i++) {
  const p = points[i], normal = getRouteNormal(points, i)
  if (p.distanceMeters >= 5650 && p.distanceMeters <= 5780) continue
  // 周辺50m以内の区域を候補にし、中心を含む連続区間だけを採用する。
  const intervals = mergeIntervals(boxes.filter(b => p.x >= b.minX - 50 && p.x <= b.maxX + 50
    && p.z >= b.minZ - 50 && p.z <= b.maxZ + 50)
    .flatMap(b => sectionIntervals(p.x, p.z, normal, b.rings)))
  const interval = intervals.find(([a, b]) => a <= 0 && b >= 0)
  if (!interval) continue
  const half = getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
  const censusHalf = getCensusRoadWidthAtDistance(p.distanceMeters) / 2 + ROAD_SHOULDER_WIDTH_PER_SIDE_METERS
  rows.push({ station: p.distanceMeters, negative: -interval[0] - half, positive: interval[1] - half,
    censusNegative: -interval[0] - censusHalf, censusPositive: interval[1] - censusHalf })
}
assert.ok(rows.length > 500, '道路区域との照合地点が不足しています')
// 白線から更新した幅で余幅は縮むため、区域探索の候補はセンサス代表幅で比較する。
const candidates = rows.filter(r => r.censusNegative > 2 && r.censusPositive > 2 && r.station >= 4300 && r.station <= 4328)
assert.ok(candidates.length >= 3, '4.3km付近の区域幅照合が変わっています')
const middle = candidates[Math.floor(candidates.length / 2)]
console.log(`道路区域照合 ${rows.length}地点 / 4.3km付近の両側余幅の例 ${middle.station.toFixed(1)}m: `
  + `${middle.negative.toFixed(2)}m・${middle.positive.toFixed(2)}m。車道・歩道・待避所の区別は未確認。`)
