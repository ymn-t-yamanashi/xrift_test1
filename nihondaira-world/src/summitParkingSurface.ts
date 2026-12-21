import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadsideParkingHeight } from './roadsideParking'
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
  const triangle = (a: Point, b: Point, c: Point) => {
    const lengths = [length(a, b), length(b, c), length(c, a)]
    const longest = lengths.indexOf(Math.max(...lengths))
    if (lengths[longest] > 1.5) {
      if (longest === 0) { const m = midpoint(a, b); triangle(a, m, c); triangle(m, b, c) }
      else if (longest === 1) { const m = midpoint(b, c); triangle(a, b, m); triangle(a, m, c) }
      else { const m = midpoint(c, a); triangle(a, b, m); triangle(m, b, c) }
      return
    }
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    indices.push(vertex(a), vertex(cross > 0 ? c : b), vertex(cross > 0 ? b : c))
  }
  const outline: readonly Point[] = SUMMIT_PARKING_OUTLINE
  const faces = ShapeUtils.triangulateShape(outline.map(([x, z]) => new Vector2(x, z)), [])
  for (const [a, b, c] of faces) triangle(outline[a], outline[b], outline[c])
  // 道路との接続部分を除き、舗装端を地中に延ばす。
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length], steps = Math.ceil(length(a, b))
    for (let j = 0; j < steps; j++) {
      const point = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      const p = point(j / steps), q = point((j + 1) / steps), m = midpoint(p, q)
      const projection = getNearestRouteProjection(m[0], m[1], points, index)
      if (projection.nearestDistance < getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2 + 1) continue
      const lp = getSummitParkingLocalCoordinates(p[0], p[1], layout), lq = getSummitParkingLocalCoordinates(q[0], q[1], layout)
      const py = elevation(p[0], p[1]), qy = elevation(q[0], q[1]), n = positions.length / 3
      positions.push(lp.x, py, lp.z, lq.x, qy, lq.z, lp.x, py - 0.4, lp.z, lq.x, qy - 0.4, lq.z)
      uvs.push(0, 0, 1, 0, 0, 0.04, 1, 0.04)
      indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3)
    }
  }
  const surface = geometry(positions, indices, uvs), sample = createParkingSurfaceSampler(surface)
  const paintPositions: number[] = [], paintIndices: number[] = []
  for (const [start, end] of imageLines) {
    const a = imagePoint(start), b = imagePoint(end), len = length(a, b), steps = Math.ceil(len / 0.35)
    const nx = -(b[1] - a[1]) / len * 0.06, nz = (b[0] - a[0]) / len * 0.06
    const edge = (t: number, side: number): Point => [a[0] + (b[0] - a[0]) * t + side * nx, a[1] + (b[1] - a[1]) * t + side * nz]
    for (let i = 0; i < steps; i++) {
      const corners = [edge(i / steps, -1), edge(i / steps, 1), edge((i + 1) / steps, -1), edge((i + 1) / steps, 1)]
      if (!corners.every(([x, z]) => isInsideSummitParkingFootprint(x, z, layout))) continue
      const local = corners.map(([x, z]) => getSummitParkingLocalCoordinates(x, z, layout))
      const heights = local.map(p => sample(p.x, p.z))
      const n = paintPositions.length / 3
      local.forEach((p, j) => paintPositions.push(p.x, heights[j] + PARKING_PAINT_CLEARANCE, p.z))
      paintIndices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2)
    }
  }
  return { layout, heightAt: sample, surface, markings: geometry(paintPositions, paintIndices) }
}
