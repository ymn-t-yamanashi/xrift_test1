import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadsideParkingHeight } from './roadsideParking'
import { ROAD_PAINT_PERIOD_METERS } from './roadPaint'
import { createParkingSurfaceSampler, PARKING_PAINT_CLEARANCE } from './roadsideParkingMarkings'
import { SUMMIT_PARKING_OUTLINE } from './summitParkingData'
import { getSummitParkingLayout, getSummitParkingLocalCoordinates, isInsideSummitParkingFootprint } from './summitFacilities'
import { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
import type { RoadPoint } from './route'

type Point = readonly [number, number]
const geometry = (positions: number[], indices: number[], uvs?: number[]) => {
  const result = new BufferGeometry()
  result.setAttribute('position', new Float32BufferAttribute(positions, 3))
  if (uvs) result.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  result.setIndex(indices)
  result.computeVertexNormals()
  return result
}

// 静岡県 VIRTUAL SHIZUOKA / CC BY 4.0 の2021年オルソ画像を加工して判読。
// 5m格子付き照合画像上の線から位置を推定。画像の原本は同梱しない。
const imagePoint = ([x, z]: Point): Point => [2325 + x / 10, 765 + z / 10]
const imageLines: Point[][] = [
  [[480, 712], [783, 597]], [[783, 597], [718, 309]],
  [[480, 712], [440, 608]], [[440, 608], [718, 309]],
  [[488, 700], [730, 446]], [[543, 680], [746, 474]],
  [[451, 641], [724, 361]], [[462, 677], [734, 407]],
  [[457, 572], [485, 599]], [[542, 487], [573, 514]],
  [[629, 399], [659, 428]], [[701, 328], [730, 356]],
  [[535, 548], [566, 579]], [[622, 462], [651, 490]],
  [[709, 375], [740, 405]], [[547, 598], [578, 624]],
  [[636, 509], [665, 535]], [[723, 422], [749, 450]],
  [[646, 555], [674, 583]], [[733, 467], [761, 495]],
  [[515, 768], [799, 656]], [[550, 857], [820, 754]],
  [[532, 812], [810, 705]],
  [[570, 914], [834, 814]], [[640, 996], [803, 933]],
  [[601, 954], [825, 867]],
  [[770, 255], [912, 896]], [[806, 252], [950, 885]],
  [[314, 583], [424, 850]], [[351, 574], [456, 839]],
  [[406, 422], [438, 465]], [[438, 465], [644, 300]],
]
const addDividers = (a: Point, b: Point, offset: Point, count: number) => {
  for (let i = 0; i <= count; i++) {
    const t = i / count, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t
    imageLines.push([[x, z], [x + offset[0], z + offset[1]]])
  }
}
addDividers([515, 768], [799, 656], [35, 89], 12)
addDividers([570, 914], [834, 814], [70, 82], 11)
addDividers([770, 255], [912, 896], [40, -3], 26)
addDividers([314, 583], [424, 850], [37, -9], 11)
addDividers([438, 465], [644, 300], [-31, -43], 8)

// 公開外形を細分化し、地形と道路終端に沿う舗装と歩行用衝突面を作る。
export const createSummitParkingSurface = (points: readonly RoadPoint[]) => {
  const layout = getSummitParkingLayout(points), index = createRouteSegmentIndex(points)
  const positions: number[] = [], indices: number[] = [], uvs: number[] = []
  const vertices = new Map<string, number>()
  const smooth = (n: number) => { const t = Math.max(0, Math.min(1, n)); return t * t * (3 - 2 * t) }
  const elevation = (x: number, z: number) => {
    const ground = getRoadsideParkingHeight(x, z, points, index) + 0.10
    const p = getNearestRouteProjection(x, z, points, index)
    const half = getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2
    const blend = 1 - smooth((p.nearestDistance - half) / 2)
    const road = p.nearestHeight + ROAD_SURFACE_Y_OFFSET_METERS
      + getRoadCrossfallHeight(Math.max(-half, Math.min(half, p.signedLateralDistance)), p.nearestDistanceMeters) - 0.035
    return ground + (road - ground) * blend - layout.centerY
  }
  const vertex = ([x, z]: Point) => {
    const key = x.toFixed(5) + ':' + z.toFixed(5), found = vertices.get(key)
    if (found !== undefined) return found
    const local = getSummitParkingLocalCoordinates(x, z, layout), id = positions.length / 3
    positions.push(local.x, elevation(x, z), local.z); uvs.push(x / 12, z / 12)
    vertices.set(key, id)
    return id
  }
  const length = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const midpoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const pointKey = ([x, z]: Point) => x.toFixed(6) + ':' + z.toFixed(6)
  const edgeKey = (a: Point, b: Point) => [pointKey(a), pointKey(b)].sort().join('/')
  const heights = new Map<string, number>()
  const height = (p: Point) => {
    const key = pointKey(p), cached = heights.get(key)
    if (cached !== undefined) return cached
    const y = elevation(p[0], p[1])
    heights.set(key, y)
    return y
  }
  const splits = new Map<string, Point>()
  type Triangle = readonly [Point, Point, Point]
  const leaves: Triangle[] = []
  const refine = (a: Point, b: Point, c: Point) => {
    const edges = [[a, b], [b, c], [c, a]] as const
    const lengths = edges.map(([p, q]) => length(p, q))
    const longest = lengths.indexOf(Math.max(...lengths)), span = lengths[longest]
    let needsSplit = span > 6
    if (!needsSplit && span > 1.5) {
      for (const [p, q] of edges) {
        for (const t of [0.25, 0.5, 0.75]) {
          const x: Point = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
          if (Math.abs(height(x) - (height(p) * (1 - t) + height(q) * t)) > 0.015) needsSplit = true
        }
        if (needsSplit) break
      }
      for (const [u, v, w] of [[1/3, 1/3, 1/3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) {
        if (needsSplit) break
        const p: Point = [a[0]*u + b[0]*v + c[0]*w, a[1]*u + b[1]*v + c[1]*w]
        if (Math.abs(height(p) - (height(a)*u + height(b)*v + height(c)*w)) > 0.015) needsSplit = true
      }
    }
    if (!needsSplit) { leaves.push([a, b, c]); return }
    const [p, q] = edges[longest], m = midpoint(p, q)
    splits.set(edgeKey(p, q), m)
    if (longest === 0) { refine(a, m, c); refine(m, b, c) }
    else if (longest === 1) { refine(a, b, m); refine(a, m, c) }
    else { refine(a, b, m); refine(m, b, c) }
  }
  const outline: readonly Point[] = SUMMIT_PARKING_OUTLINE
  const faces = ShapeUtils.triangulateShape(outline.map(([x, z]) => new Vector2(x, z)), [])
  for (const [a, b, c] of faces) refine(outline[a], outline[b], outline[c])
  const boundary = new Map<string, { a: Point; b: Point; count: number }>()
  // 隣接面で分割された辺を共有し、舗装に亀裂が生じないようにする。
  const stitch = (a: Point, b: Point, c: Point) => {
    const ab = splits.get(edgeKey(a, b)), bc = splits.get(edgeKey(b, c)), ca = splits.get(edgeKey(c, a))
    if (ab) { stitch(a, ab, c); stitch(ab, b, c); return }
    if (bc) { stitch(a, b, bc); stitch(a, bc, c); return }
    if (ca) { stitch(a, b, ca); stitch(ca, b, c); return }
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    indices.push(vertex(a), vertex(cross > 0 ? c : b), vertex(cross > 0 ? b : c))
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const key = edgeKey(p, q), old = boundary.get(key)
      if (old) old.count++
      else boundary.set(key, { a: p, b: q, count: 1 })
    }
  }
  for (const [a, b, c] of leaves) stitch(a, b, c)
  // 外周の上端は舗装と同じ高さを使い、地中へ延ばす。
  for (const { a, b, count } of boundary.values()) {
    if (count !== 1) continue
    const steps = Math.ceil(length(a, b))
    for (let j = 0; j < steps; j++) {
      const point = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      const p = point(j / steps), q = point((j + 1) / steps), m = midpoint(p, q)
      const projection = getNearestRouteProjection(m[0], m[1], points, index)
      if (projection.nearestDistance < getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2 + 1) continue
      const lp = getSummitParkingLocalCoordinates(p[0], p[1], layout), lq = getSummitParkingLocalCoordinates(q[0], q[1], layout)
      const py = height(a) + (height(b) - height(a)) * j / steps
      const qy = height(a) + (height(b) - height(a)) * (j + 1) / steps, n = positions.length / 3
      positions.push(lp.x, py, lp.z, lq.x, qy, lq.z, lp.x, py - 0.4, lp.z, lq.x, qy - 0.4, lq.z)
      uvs.push(0, 0, 1, 0, 0, 0.04, 1, 0.04)
      indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3)
    }
  }
  const surface = geometry(positions, indices, uvs), sample = createParkingSurfaceSampler(surface)
  const paintPositions: number[] = [], paintIndices: number[] = [], paintUvs: number[] = []
  for (const [start, end] of imageLines) {
    const a = imagePoint(start), b = imagePoint(end), len = length(a, b), steps = Math.ceil(len / 0.35)
    const nx = -(b[1] - a[1]) / len * 0.06, nz = (b[0] - a[0]) / len * 0.06
    const phase = ((a[0] * 0.017 + a[1] * 0.013) % 1 + 1) % 1
    const edge = (t: number, side: number): Point => [a[0] + (b[0] - a[0]) * t + side * nx, a[1] + (b[1] - a[1]) * t + side * nz]
    for (let i = 0; i < steps; i++) {
      const corners = [edge(i / steps, -1), edge(i / steps, 1), edge((i + 1) / steps, -1), edge((i + 1) / steps, 1)]
      if (!corners.every(([x, z]) => isInsideSummitParkingFootprint(x, z, layout))) continue
      const local = corners.map(([x, z]) => getSummitParkingLocalCoordinates(x, z, layout))
      const heights = local.map(p => sample(p.x, p.z))
      const n = paintPositions.length / 3
      local.forEach((p, j) => paintPositions.push(p.x, heights[j] + PARKING_PAINT_CLEARANCE, p.z))
      for (const t of [i / steps, (i + 1) / steps]) {
        const along = phase + t * len / ROAD_PAINT_PERIOD_METERS
        paintUvs.push(0, along, 1, along)
      }
      paintIndices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2)
    }
  }
  return { layout, heightAt: sample, surface, markings: geometry(paintPositions, paintIndices, paintUvs) }
}
