import { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { getRoadsideParkingHeight } from './roadsideParking'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

// 本線の舗装高から路肩の地形へつなぎ、外縁だけを地面へ沈める。
export const getRoadsidePavementHeight = (
  station: number, offset: number, side: number, edgeFraction: number,
  x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
) => {
  const half = getRoadSurfaceWidthAtDistance(station) / 2
  const road = getRoadRenderPointAtDistance(station, points)
  const roadHeight = road.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(offset * side, station)
  if (offset <= half) return roadHeight + 0.002
  const distance = offset - half
  const ground = getRoadsideParkingHeight(x, z, points, index)
  const normal = getRoadCorridorNormalAtDistance(points, station)
  const edgeX = road.x + normal.x * half * side, edgeZ = road.z + normal.z * half * side
  const edgeGround = getRoadsideParkingHeight(edgeX, edgeZ, points, index)
  const edgeRoad = road.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(half * side, station)
  const correction = edgeRoad + 0.002 - (edgeGround + 0.007)
  const blend = smooth(distance / 0.8)
  const fade = smooth((edgeFraction - 0.92) / 0.08) * smooth(distance / 0.15)
  return ground + 0.007 + 0.033 * blend + correction * (1 - blend) - 0.065 * fade
}
