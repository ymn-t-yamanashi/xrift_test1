import {
  PREVIOUS_ROUTE_START_OFFSET_METERS,
  type RoadPoint,
} from './route'
import { ROAD_RENDER_POINTS } from './roadGeometry'
import { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'

export const ROUTE_NICKNAMES = [
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 200, name: 'アンデス直線' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 200, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 400, name: 'S字' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 400, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 500, name: '小おでん' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 500, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 700, name: 'おでん屋コーナー' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 700, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 900, name: 'Z2コーナー' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 900, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 1100, name: 'ヘアピン' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 2000, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 2301, name: '料金所跡最終コーナー' },
] as const

const ROUTE_SEGMENT_INDEX = createRouteSegmentIndex(ROAD_RENDER_POINTS)

// ２輪スリップは古い模式図と現地投稿で位置関係が食い違うため、確認まで表示しない。

export const getRouteDistance = (
  x: number,
  z: number,
  points: readonly RoadPoint[] = ROAD_RENDER_POINTS,
) => {
  const routeSegmentIndex = points === ROAD_RENDER_POINTS ? ROUTE_SEGMENT_INDEX : createRouteSegmentIndex(points)
  return getNearestRouteProjection(x, z, points, routeSegmentIndex).nearestDistanceMeters
}

export const getRouteProgress = (x: number, z: number) => {
  const distanceMeters = getRouteDistance(x, z)
  const nickname = ROUTE_NICKNAMES.find(({ fromMeters, toMeters }) =>
    distanceMeters >= fromMeters && distanceMeters < toMeters,
  )?.name ?? '通称未確認'

  return {
    distanceMeters,
    kilometerPostMeters: Math.round(distanceMeters / 100) * 100,
    nickname,
  }
}
