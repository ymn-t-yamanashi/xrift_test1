import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import { getRoadSurfaceWidthAtDistance, WORLD_CONFIG } from './constants'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance, ROAD_RENDER_POINTS } from './roadGeometry'
import type { RoadPoint } from './route'
import { ROADSIDE_PARKING_OUTLINE } from './roadsideParkingData'
import { ROADSIDE_PARKING_ENTRANCE } from './roadFixtures'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { getShoulderSurfaceHeight } from './terrainShoulder'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainGridSurfaceHeight } from './terrainPlacement'

const outline: readonly (readonly [number, number])[] = ROADSIDE_PARKING_OUTLINE
const accessPoint = (station: number, offset: number, points: readonly RoadPoint[]) => {
  const p = getRoadRenderPointAtDistance(station, points), n = getRoadCorridorNormalAtDistance(points, station)
  return [p.x + n.x * offset, p.z + n.z * offset] as const
}
const entrance = ROADSIDE_PARKING_ENTRANCE
const accessOutline = [entrance.from, entrance.to].flatMap((s, i) => {
  const offsets = [getRoadSurfaceWidthAtDistance(s) / 2, 7.5]
  if (i === 1) offsets.reverse()
  return offsets.map(offset => accessPoint(s, offset, ROAD_RENDER_POINTS))
})

const nearOutline = (outline: readonly (readonly [number, number])[]) => {
  const bounds = { minX: Math.min(...outline.map(p => p[0])), maxX: Math.max(...outline.map(p => p[0])),
    minZ: Math.min(...outline.map(p => p[1])), maxZ: Math.max(...outline.map(p => p[1])) }
  return (x: number, z: number, margin: number) => {
    if (x < bounds.minX - margin || x > bounds.maxX + margin || z < bounds.minZ - margin || z > bounds.maxZ + margin) return false
    let inside = false
    for (let i = 0; i < outline.length; i += 1) {
      const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % outline.length]
      if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
      const dx = bx - ax, dz = bz - az
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      if (Math.hypot(x - ax - t * dx, z - az - t * dz) <= margin) return true
    }
    return inside
  }
}
const nearParkingOutline = nearOutline(outline), nearAccessOutline = nearOutline(accessOutline)

// 駐車場と入口の舗装へ樹冠や草が入り込むのを防ぐ。
export const isNearRoadsideParking = (x: number, z: number, margin = 0) =>
  nearParkingOutline(x, z, margin) || nearAccessOutline(x, z, margin)

// 舗装は地形と専用路肩の描画面に沿わせる。勾配は現行地形の推定値を使う。
export const getRoadsideParkingHeight = (
  x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
) => {
  const ground = getTerrainHeight(x, z, points, index)
  const half = getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2
  if (ground.distanceToRoad <= half + WORLD_CONFIG.terrainRoadCutMargin) {
    const projection = getNearestRouteProjection(x, z, points, index)
    const side = Math.sign(projection.signedLateralDistance) || 1
    const frame = getRoadRenderPointAtDistance(projection.nearestDistanceMeters, points)
    const outer = half + WORLD_CONFIG.terrainRoadCutMargin
    const ox = frame.x - Math.cos(frame.heading) * outer * side
    const oz = frame.z + Math.sin(frame.heading) * outer * side
    const outerY = getTerrainHeight(ox, oz, points, index).height + 0.01
    return getShoulderSurfaceHeight({ ...frame, distanceMeters: projection.nearestDistanceMeters },
      side, projection.nearestDistance, outerY)
  }
  return getTerrainGridSurfaceHeight(x, z, points, index, ground)
}

// 公開画像で路面が連続して見える入口を、駐車場と本線の間につなぐ。
export const createRoadsideParkingAccessGeometry = (points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const rows = 26, columns = 16
  const smooth = (n: number) => { const t = Math.max(0, Math.min(1, n)); return t * t * (3 - 2 * t) }
  for (let i = 0; i <= rows; i++) {
    const station = entrance.from + (entrance.to - entrance.from) * i / rows
    const half = getRoadSurfaceWidthAtDistance(station) / 2
    for (let j = 0; j <= columns; j++) {
      const offset = half + (7.5 - half) * j / columns
      const [x, z] = accessPoint(station, offset, points)
      const lift = 0.007 + 0.073 * smooth((offset - half) / 0.8) - 0.10 * smooth((offset - 5.8) / 1.0)
      positions.push(x, getRoadsideParkingHeight(x, z, points, index) + lift, z)
      uvs.push(x / 12, z / 12)
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
    const a = i * (columns + 1) + j, b = a + columns + 1
    indices.push(a, a + 1, b, a + 1, b + 1, b)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices); geometry.computeVertexNormals()
  return geometry
}

export const createRoadsideParkingGeometry = (points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const vertices = new Map<string, number>()
  type Point = readonly [number, number]
  const vertex = ([x, z]: Point) => {
    const key = `${x.toFixed(5)}:${z.toFixed(5)}`
    const previous = vertices.get(key)
    if (previous !== undefined) return previous
    const id = positions.length / 3
    positions.push(x, getRoadsideParkingHeight(x, z, points, index) + 0.08, z)
    uvs.push(x / 12, z / 12)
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
  const faces = ShapeUtils.triangulateShape(outline.map(([x, z]) => new Vector2(x, z)), [])
  for (const [a, b, c] of faces) triangle(outline[a], outline[b], outline[c])
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
