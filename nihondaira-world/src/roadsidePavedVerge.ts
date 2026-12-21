import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance, ROAD_RENDER_POINTS } from './roadGeometry'
import { getRoadsideParkingHeight } from './roadsideParking'
import { ROAD_VERGE } from './roadVergeData'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'

// 公開道路区域と航空写真から推定した舗装帯の幅を滑らかにつなぐ。
export const getRoadVergeWidth = (station: number) => {
  const { from, to, widths } = ROAD_VERGE
  if (station <= from || station >= to) return 0
  const slope = (i: number) => {
    if (i === 0 || i === widths.length - 1) return 0
    const before = (widths[i][1] - widths[i - 1][1]) / (widths[i][0] - widths[i - 1][0])
    const after = (widths[i + 1][1] - widths[i][1]) / (widths[i + 1][0] - widths[i][0])
    return before * after <= 0 ? 0 : 2 * before * after / (before + after)
  }
  for (let i = 1; i < widths.length; i++) {
    const [a, wa] = widths[i - 1], [b, wb] = widths[i]
    if (station <= b) {
      const t = (station - a) / (b - a), t2 = t * t, t3 = t2 * t
      return Math.max(0, (2 * t3 - 3 * t2 + 1) * wa + (t3 - 2 * t2 + t) * (b - a) * slope(i - 1)
        + (-2 * t3 + 3 * t2) * wb + (t3 - t2) * (b - a) * slope(i))
    }
  }
  return 0
}

export const getRoadVergePoint = (station: number, offset: number, points: readonly RoadPoint[]) => {
  const p = getRoadRenderPointAtDistance(station, points), n = getRoadCorridorNormalAtDistance(points, station)
  return { x: p.x + n.x * offset * ROAD_VERGE.side, z: p.z + n.z * offset * ROAD_VERGE.side }
}

export const createRoadVergeGeometry = (points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const rows = (ROAD_VERGE.to - ROAD_VERGE.from) * 4, columns = 12
  for (let i = 0; i <= rows; i++) {
    const station = ROAD_VERGE.from + i / 4
    const half = getRoadSurfaceWidthAtDistance(station) / 2, width = getRoadVergeWidth(station)
    for (let j = 0; j <= columns; j++) {
      const t = j / columns, offset = half - 0.12 + (width + 0.12) * t
      const { x, z } = getRoadVergePoint(station, offset, points)
      const edge = Math.max(0, (t - 0.92) / 0.08), fade = edge * edge * (3 - 2 * edge)
      positions.push(x, getRoadsideParkingHeight(x, z, points, index) + 0.04 - 0.065 * fade, z)
      uvs.push(x / 12, z / 12)
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
    const a = i * (columns + 1) + j, b = a + columns + 1
    indices.push(a, b, a + 1, a + 1, b, b + 1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.computeBoundingSphere()
  return geometry
}

// 舗装帯へ樹木や草が入り込まないようにする。
const outline = [1, -1].flatMap(direction => {
  const count = (ROAD_VERGE.to - ROAD_VERGE.from) * 4
  return Array.from({ length: count + 1 }, (_, i) => {
    const station = direction === 1 ? ROAD_VERGE.from + i / 4 : ROAD_VERGE.to - i / 4
    const half = getRoadSurfaceWidthAtDistance(station) / 2
    return getRoadVergePoint(station, direction === 1 ? half - 0.12 : half + getRoadVergeWidth(station), ROAD_RENDER_POINTS)
  })
})
const bounds = {
  minX: Math.min(...outline.map(p => p.x)), maxX: Math.max(...outline.map(p => p.x)),
  minZ: Math.min(...outline.map(p => p.z)), maxZ: Math.max(...outline.map(p => p.z)),
}
export const isNearRoadVerge = (x: number, z: number, margin = 0) => {
  if (x < bounds.minX - margin || x > bounds.maxX + margin || z < bounds.minZ - margin || z > bounds.maxZ + margin) return false
  let inside = false
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length], dx = b.x - a.x, dz = b.z - a.z
    if ((a.z > z) !== (b.z > z) && x < a.x + dx * (z - a.z) / dz) inside = !inside
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    if (Math.hypot(x - a.x - t * dx, z - a.z - t * dz) <= margin + 1e-8) return true
  }
  return inside
}
