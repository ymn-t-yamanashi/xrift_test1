import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { JUNCTION_BARRIER, JUNCTION_RINGS } from './plateauJunctionData'
import { PLATEAU_INTERSECTION_CENTER } from './plateauIntersectionData'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { ROAD_SURFACE_Y_OFFSET_METERS } from './roadMesh'
import { getRoadsideParkingHeight } from './roadsideParking'
import { getRoadWeatheringTint } from './roadSurface'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import type { RoadPoint } from './route'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'

type Point = readonly [number, number]
const rings: readonly (readonly Point[])[] = JUNCTION_RINGS

// 公開道路面に標高がないため、接合部は本線の高さから既存地形へ補間する。
export const getJunctionSurfaceHeight = (x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const projection = getNearestRouteProjection(x, z, points, index)
  const half = getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2
  const outside = projection.nearestDistance - half
  // 本線との重なりは舗装面より低くし、既存の標示と横断勾配を維持する。
  const roadY = projection.nearestHeight + ROAD_SURFACE_Y_OFFSET_METERS
    + getRoadCrossfallHeight(Math.max(-half, Math.min(half, projection.signedLateralDistance)), projection.nearestDistanceMeters) - 0.025
  if (outside <= 0) return roadY
  const groundY = getRoadsideParkingHeight(x, z, points, index) + 0.055
  const t = Math.min(1, outside / 2)
  const blend = t * t * (3 - 2 * t)
  return roadY + (groundY - roadY) * blend
}

// 交差部は路肩の描画面に早めに接続し、舗装の間に地表が露出するのを防ぐ。
export const getIntersectionSurfaceHeight = (x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const projection = getNearestRouteProjection(x, z, points, index)
  const half = getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2
  const outside = projection.nearestDistance - half
  if (outside <= 0) return getJunctionSurfaceHeight(x, z, points, index)
  const ground = getRoadsideParkingHeight(x, z, points, index)
  const t = Math.min(1, outside / 0.15)
  return ground - 0.02 + 0.075 * t * t * (3 - 2 * t)
}

// 本線端で高さを合わせ、重なる内側は徐々に本線の下へ収める。
export const getUpperJunctionSurfaceHeight = (x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const q = getNearestRouteProjection(x, z, points, index)
  const outside = q.nearestDistance - getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2
  const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t) }
  const base = getJunctionSurfaceHeight(x, z, points, index) + 0.025
  if (outside <= 0) return base - 0.002 - 0.023 * smooth(-outside / 0.5)
  const ground = getTerrainPlacementHeight(x, z, points, index, getTerrainHeight(x, z, points, index))
  return Math.max(base - 0.025 * smooth(outside / 2) - 0.002 * (1 - smooth(outside / 0.5)),
    ground - 0.01 + 0.065 * smooth(outside / 0.3))
}

// 全三角形へ同じ上限を使い、隣接面で分割が食い違うのを防ぐ。
export const UPPER_JUNCTION_TRIANGLE_SPAN_METERS = 0.8

// 本線との接合付近を細かく分割し、離れた枝道の描画量を抑える。
export const getIntersectionTriangleSpan = (a: Point, b: Point, c: Point) => {
  const [cx, cz] = PLATEAU_INTERSECTION_CENTER
  const near = [a, b, c].some(([x, z]) => (x - cx) ** 2 + (z - cz) ** 2 < 40 ** 2)
  return near ? 0.4 : 1.25
}

// 外形を細分化し、描画と衝突で同じ地形追従面を使う。
export const createJunctionGeometry = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode, shapeRings: readonly (readonly Point[])[] = rings,
  surfaceHeight = getJunctionSurfaceHeight, maxSpan: number | ((a: Point, b: Point, c: Point) => number) = 1.25, roadAligned = false,
) => {
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = []
  const vertices = new Map<string, number>()
  const vertex = ([x, z]: Point) => {
    const key = `${x.toFixed(5)}:${z.toFixed(5)}`
    const previous = vertices.get(key)
    if (previous !== undefined) return previous
    const id = positions.length / 3
    positions.push(x, surfaceHeight(x, z, points, index), z)
    if (roadAligned) {
      const q = getNearestRouteProjection(x, z, points, index)
      const u = 0.5 - q.signedLateralDistance / getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters)
      uvs.push(u, q.nearestDistanceMeters / 12)
      colors.push(...getRoadWeatheringTint(q.nearestDistanceMeters, u))
    } else {
      uvs.push(x / 12, z / 12)
      colors.push(1, 1, 1)
    }
    vertices.set(key, id)
    return id
  }
  const length = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const midpoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const triangle = (a: Point, b: Point, c: Point) => {
    const lengths = [length(a, b), length(b, c), length(c, a)]
    const longest = lengths.indexOf(Math.max(...lengths))
    if (lengths[longest] > (typeof maxSpan === 'number' ? maxSpan : maxSpan(a, b, c))) {
      if (longest === 0) { const m = midpoint(a, b); triangle(a, m, c); triangle(m, b, c) }
      else if (longest === 1) { const m = midpoint(b, c); triangle(a, b, m); triangle(a, m, c) }
      else { const m = midpoint(c, a); triangle(a, b, m); triangle(m, b, c) }
      return
    }
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (Math.abs(cross) < 1e-9) return
    indices.push(vertex(a), vertex(cross > 0 ? c : b), vertex(cross > 0 ? b : c))
  }
  const vectors = shapeRings.map(r => r.map(([x, z]) => new Vector2(x, z)))
  const flat = shapeRings.flat()
  for (const [a, b, c] of ShapeUtils.triangulateShape(vectors[0], vectors.slice(1))) triangle(flat[a], flat[b], flat[c])
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

// 本線の柵を開けた区間では、進入部の外周から2mの位置に不可視の衝突柵を置く。
export const createJunctionBarrierSegments = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode, paths: readonly (readonly Point[])[] = [JUNCTION_BARRIER],
) => {
  const segments: { position: [number, number, number]; angle: number; length: number }[] = []
  for (const path of paths) for (let i = 1; i < path.length; i += 1) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i]
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)))
    for (let j = 0; j < steps; j += 1) {
      const x0 = ax + (bx - ax) * j / steps, z0 = az + (bz - az) * j / steps
      const x1 = ax + (bx - ax) * (j + 1) / steps, z1 = az + (bz - az) * (j + 1) / steps
      const y0 = getJunctionSurfaceHeight(x0, z0, points, index), y1 = getJunctionSurfaceHeight(x1, z1, points, index)
      segments.push({ position: [(x0 + x1) / 2, (y0 + y1) / 2 + 0.525, (z0 + z1) / 2],
        angle: Math.atan2(x1 - x0, z1 - z0), length: Math.hypot(x1 - x0, z1 - z0) })
    }
  }
  return segments
}

export const isNearJunctionArea = (x: number, z: number, margin = 0, shapeRings: readonly (readonly Point[])[] = rings) => {
  let inside = false
  for (const ring of shapeRings) {
    let inRing = false
    for (let i = 0; i < ring.length; i += 1) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length]
      if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inRing = !inRing
      const dx = bx - ax, dz = bz - az
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      if ((x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 <= margin ** 2) return true
    }
    if (inRing) inside = !inside
  }
  return inside
}

// 案内板の仮位置が進入部に重なる場合、最も近い道路外側へ寄せる。
export const getJunctionVergePoint = (
  x: number, z: number, clearance: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
): Point => {
  if (!isNearJunctionArea(x, z, clearance)) return [x, z]
  const outer = rings[0]
  const signedArea = outer.reduce((sum, [ax, az], i) => {
    const [bx, bz] = outer[(i + 1) % outer.length]
    return sum + ax * bz - bx * az
  }, 0)
  const candidates: { point: Point; distance: number }[] = []
  for (let i = 0; i < outer.length; i += 1) {
    const [ax, az] = outer[i], [bx, bz] = outer[(i + 1) % outer.length]
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz)
    if (length < 1e-6) continue
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (length * length)))
    const sign = signedArea > 0 ? 1 : -1
    const px = ax + dx * t + sign * dz / length * (clearance + 0.05)
    const pz = az + dz * t - sign * dx / length * (clearance + 0.05)
    const projection = getNearestRouteProjection(px, pz, points, index)
    if (isNearJunctionArea(px, pz, clearance)
      || projection.nearestDistance < getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2 + clearance) continue
    candidates.push({ point: [px, pz], distance: Math.hypot(px - x, pz - z) })
  }
  candidates.sort((a, b) => a.distance - b.distance)
  return candidates[0]?.point ?? [x, z]
}
