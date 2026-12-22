import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'

// 位置は案内用の推定値。標識は両方向から読めるよう道路の進行方向へ向ける。
export const HISTORIC_TOLL_MARKER = {
  side: -1, clearanceMeters: 2.6, embedMeters: 0.35,
  boardWidth: 1.9, boardHeight: 0.72, boardDepth: 0.12, boardCenterHeight: 1.8,
} as const

export const getHistoricTollMarkerPlacement = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode, station: number,
) => {
  const { side, clearanceMeters } = HISTORIC_TOLL_MARKER
  const point = getRoadRenderPointAtDistance(station, points)
  const normal = getRoadCorridorNormalAtDistance(points, station)
  const length = Math.hypot(normal.x, normal.z) || 1
  const nx = normal.x / length, nz = normal.z / length
  const offset = getRoadSurfaceWidthAtDistance(station) / 2 + clearanceMeters
  const x = point.x + nx * offset * side, z = point.z + nz * offset * side
  const ground = getTerrainPlacementHeight(x, z, points, index, getTerrainHeight(x, z, points, index))
  return { position: [x, ground, z] as [number, number, number], yaw: Math.atan2(nz, -nx) }
}
