import {
  type RoadPoint,
} from './route'
import { ROAD_RENDER_POINTS } from './roadGeometry'
import { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'

const ROUTE_SEGMENT_INDEX = createRouteSegmentIndex(ROAD_RENDER_POINTS)

// 古い模式図の通称は現行中心線上の位置を確認できていないため、確定するまで未確認として扱う。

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

  return {
    distanceMeters,
    kilometerPostMeters: Math.round(distanceMeters / 100) * 100,
    nickname: '通称未確認',
  }
}
