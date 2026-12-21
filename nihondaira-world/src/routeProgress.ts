import {
  type RoadPoint,
} from './route'
import { ROAD_RENDER_POINTS } from './roadGeometry'
import { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
import { SHIZUOKA_ROAD_ELEVATION_DATUM } from './shizuokaRoadProfile'
import { getRouteHorizontalDistance, getRouteHorizontalLength } from './routeMeasure'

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
  const horizontalDistanceMeters = getRouteHorizontalDistance(distanceMeters, ROAD_RENDER_POINTS)

  return {
    distanceMeters,
    horizontalDistanceMeters,
    kilometerPostMeters: Math.min(Math.floor(getRouteHorizontalLength(ROAD_RENDER_POINTS) / 100) * 100,
      Math.round(horizontalDistanceMeters / 100) * 100),
    roadHeightFromStartMeters: projection.nearestHeight - ROAD_RENDER_POINTS[0].y,
    nickname: '通称未確認',
  }
}

export const MAX_HORIZONTAL_MOVEMENT_SPEED_METERS_PER_SECOND = 15
export const MIN_HORIZONTAL_MOVEMENT_SPEED_METERS_PER_SECOND = 0.25
// フライ時の鉛直移動を含む表示用。大きな位置の飛びは再配置として扱う。
export const MAX_SPATIAL_MOVEMENT_SPEED_METERS_PER_SECOND = 60
type Position3D = { x: number; y: number; z: number }

export const getSpatialMovementSample = (previous: Position3D, current: Position3D, deltaSeconds: number, grounded = false) => {
  if (![previous.x, previous.y, previous.z, current.x, current.y, current.z, deltaSeconds].every(Number.isFinite)
    || deltaSeconds <= 0 || deltaSeconds > 3) return { speed: 0, discontinuity: true }
  const horizontal = Math.hypot(current.x - previous.x, current.z - previous.z)
  const vertical = Math.abs(current.y - previous.y)
  // 接地中の微小な上下振動を速度に含めない。
  if (grounded && horizontal < 0.08 && vertical < 0.25) return { speed: 0, discontinuity: false }
  const speed = Math.hypot(horizontal, vertical) / deltaSeconds
  if (speed > MAX_SPATIAL_MOVEMENT_SPEED_METERS_PER_SECOND) return { speed: 0, discontinuity: true }
  return { speed: speed < MIN_HORIZONTAL_MOVEMENT_SPEED_METERS_PER_SECOND ? 0 : speed, discontinuity: false }
}

// 位置の微振動を抑えるため、複数フレームの変位から表示速度を求める。
export const createSpatialMovementTracker = () => {
  let anchor: Position3D | null = null, elapsed = 0, target = 0, displayed = 0, anchorGrounded = false
  const reset = () => { anchor = null; elapsed = 0; target = 0; displayed = 0; anchorGrounded = false }
  const update = (position: Position3D, delta: number, grounded: boolean) => {
    if (![position.x, position.y, position.z, delta].every(Number.isFinite) || delta <= 0 || delta > 3) {
      reset()
      return 0
    }
    if (!anchor) {
      anchor = { ...position }; anchorGrounded = grounded
      return 0
    }
    elapsed += delta
    if (elapsed >= 0.3) {
      const sample = getSpatialMovementSample(anchor, position, elapsed, anchorGrounded && grounded)
      target = sample.speed
      if (sample.discontinuity) displayed = 0
      anchor = { ...position }; anchorGrounded = grounded; elapsed = 0
    }
    displayed += (target - displayed) * (1 - Math.exp(-delta / 0.2))
    return displayed
  }
  return { update, reset }
}

// 視点の高さはワールド原点の道路高を基準にしたモデル内の値。
export const getViewHeightFromRouteStart = (viewY: number, startRoadY: number) => viewY - startRoadY

// 静岡県公開地表の起点標高にモデルの道路高低差を加えた推定値。
export const getEstimatedRoadElevationMeters = (heightFromStart: number) =>
  SHIZUOKA_ROAD_ELEVATION_DATUM.originMeters + heightFromStart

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
