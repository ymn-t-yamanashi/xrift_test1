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
  const projection = getNearestRouteProjection(x, z, ROAD_RENDER_POINTS, ROUTE_SEGMENT_INDEX)
  const distanceMeters = projection.nearestDistanceMeters

  return {
    distanceMeters,
    kilometerPostMeters: Math.round(distanceMeters / 100) * 100,
    roadHeightFromStartMeters: projection.nearestHeight - ROAD_RENDER_POINTS[0].y,
    nickname: '通称未確認',
  }
}

export const MAX_HORIZONTAL_MOVEMENT_SPEED_METERS_PER_SECOND = 15
export const MIN_HORIZONTAL_MOVEMENT_SPEED_METERS_PER_SECOND = 0.25

export const getHorizontalMovementSpeedMetersPerSecond = (
  previousX: number,
  previousZ: number,
  currentX: number,
  currentZ: number,
  deltaSeconds: number,
) => {
  if (![previousX, previousZ, currentX, currentZ, deltaSeconds].every(Number.isFinite) || deltaSeconds <= 0) return 0
  const speedMetersPerSecond = Math.hypot(currentX - previousX, currentZ - previousZ) / deltaSeconds
  return speedMetersPerSecond < MIN_HORIZONTAL_MOVEMENT_SPEED_METERS_PER_SECOND
    || speedMetersPerSecond > MAX_HORIZONTAL_MOVEMENT_SPEED_METERS_PER_SECOND
    ? 0
    : speedMetersPerSecond
}
