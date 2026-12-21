import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { getRoadWeatheringTint } from './roadSurface'
import type { RoadPoint } from './route'
import { createRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { SUMMIT_ROAD_FROM, SUMMIT_ROAD_TO } from './summitRoadRange'
import { SUMMIT_SURFACE_BOUNDARY, SUMMIT_SURFACE_FACES, SUMMIT_SURFACE_VERTICES } from './summitRoadSurfaceData'

const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t) }
const PLANE_FROM = 6630, PLANE_TO = 6660
const contexts = new WeakMap<readonly RoadPoint[], { points: readonly RoadPoint[]; index: RouteSegmentIndexNode }>()
const getContext = (points: readonly RoadPoint[]) => {
  const cached = contexts.get(points)
  if (cached) return cached
  const local = points.filter(p => p.distanceMeters >= SUMMIT_ROAD_FROM - 5 && p.distanceMeters <= SUMMIT_ROAD_TO + 5)
  const context = { points: local, index: createRouteSegmentIndex(local) }
  contexts.set(points, context)
  return context
}

// 中央部は縦断上の3地点を通る平面とし、両端で従来の横断面へ接続する。
export const getSummitRoadSurfaceSample = (
  x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode, surfaceOffset: number,
) => {
  const projection = getNearestRouteProjection(x, z, points, index)
  // 横断方向を前後3mから求めるため、接合部の駅程も同じ断面へ戻す。
  let s = projection.nearestDistanceMeters
  for (let i = 0; i < 8; i++) {
    const p = getRoadRenderPointAtDistance(s, points), n = getRoadCorridorNormalAtDistance(points, s)
    const along = (x - p.x) * n.z - (z - p.z) * n.x
    if (Math.abs(along) < 1e-7) break
    s = Math.max(points[0].distanceMeters, Math.min(points[points.length - 1].distanceMeters, s + along))
  }
  const center = getRoadRenderPointAtDistance(s, points), normal = getRoadCorridorNormalAtDistance(points, s)
  const a = getRoadRenderPointAtDistance(PLANE_FROM, points)
  const b = getRoadRenderPointAtDistance(6641.735, points)
  const c = getRoadRenderPointAtDistance(PLANE_TO, points)
  const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z
  const determinant = bx * cz - bz * cx
  const dx = ((b.y - a.y) * cz - (c.y - a.y) * bz) / determinant
  const dz = (bx * (c.y - a.y) - cx * (b.y - a.y)) / determinant
  const plane = a.y + dx * (x - a.x) + dz * (z - a.z) + surfaceOffset
  const half = getRoadSurfaceWidthAtDistance(s) / 2
  const lateral = Math.max(-half, Math.min(half, (x - center.x) * normal.x + (z - center.z) * normal.z))
  const original = center.y + getRoadCrossfallHeight(lateral, s) + surfaceOffset
  const blend = smooth((s - PLANE_FROM) / 5) * smooth((PLANE_TO - s) / 5)
  return { height: original + (plane - original) * blend, station: s, lateral, half }
}

export const getSummitPaintHeight = (points: readonly RoadPoint[], station: number, x: number, z: number, fallback: number) => {
  if (station <= SUMMIT_ROAD_FROM || station >= SUMMIT_ROAD_TO) return fallback
  return getSummitRoadGroundHeight(points, x, z)
}

export const getSummitRoadGroundHeight = (points: readonly RoadPoint[], x: number, z: number) => {
  const context = getContext(points)
  return getSummitRoadSurfaceSample(x, z, context.points, context.index, 0).height
}

// 内側に折り込まれた道路端の白線を除き、統合した舗装外周付近だけ残す。
export const isSummitRoadEdgeBoundary = (x: number, z: number) => {
  for (const line of SUMMIT_SURFACE_BOUNDARY) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    if ((x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 < 0.95 ** 2) return true
  }
  return false
}

const insideSummitFootprint = (x: number, z: number) => {
  let inside = false
  for (const line of SUMMIT_SURFACE_BOUNDARY) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i]
    if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) inside = !inside
  }
  return inside
}

export const isSummitRoadSegmentOutside = (a: readonly [number, number], b: readonly [number, number]) => {
  if (insideSummitFootprint(a[0], a[1]) || insideSummitFootprint(b[0], b[1])) return false
  const cross = (p: readonly number[], q: readonly number[], r: readonly number[]) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  for (const line of SUMMIT_SURFACE_BOUNDARY) for (let i = 1; i < line.length; i++) {
    const c = line[i - 1], d = line[i]
    if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return false
  }
  return true
}

export const appendSummitRoadSurface = (
  points: readonly RoadPoint[], surfaceOffset: number,
  vertices: number[], uvs: number[], colors: number[], asphalt: number[], paint: number[],
) => {
  const { points: local, index } = getContext(points)
  const start = vertices.length / 3
  for (const [x, z] of SUMMIT_SURFACE_VERTICES) {
    const sample = getSummitRoadSurfaceSample(x, z, local, index, surfaceOffset)
    const u = 0.5 - sample.lateral / (2 * sample.half)
    vertices.push(x, sample.height, z)
    uvs.push(u, sample.station / 12)
    colors.push(...getRoadWeatheringTint(sample.station, u))
  }
  for (const [a, b, c, material] of SUMMIT_SURFACE_FACES) {
    const target = material === 1 ? paint : asphalt
    target.push(start + a, start + b, start + c)
  }
}
