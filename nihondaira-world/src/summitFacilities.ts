import { isNearMappedRoadArea } from './mappedRoadArea'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { isInsideDigitalTowerSite } from './digitalTower'
import { SUMMIT_PARKING_OUTLINE } from './summitParkingData'
import { isNearRoadsideParking } from './roadsideParking'
import { isNearRoadsidePullout } from './roadsidePullout'
import { createRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import type { RoadPoint } from './route'

export interface SummitParkingLayout {
  centerX: number
  centerY: number
  centerZ: number
  heading: number
}

// 衝突面を道路終点と同じ座標系へ配置するための基準点。
const SUMMIT_FRAME_OFFSET_METERS = 21.5
const parkingBounds = {
  minX: Math.min(...SUMMIT_PARKING_OUTLINE.map(p => p[0])),
  maxX: Math.max(...SUMMIT_PARKING_OUTLINE.map(p => p[0])),
  minZ: Math.min(...SUMMIT_PARKING_OUTLINE.map(p => p[1])),
  maxZ: Math.max(...SUMMIT_PARKING_OUTLINE.map(p => p[1])),
}

export const getSummitParkingLayout = (points: readonly RoadPoint[]): SummitParkingLayout => {
  const routeEnd = points[points.length - 1]
  const previous = points[points.length - 2]
  const heading = Math.atan2(routeEnd.x - previous.x, routeEnd.z - previous.z)
  const centerOffset = SUMMIT_FRAME_OFFSET_METERS

  return {
    centerX: routeEnd.x + Math.sin(heading) * centerOffset,
    centerY: routeEnd.y,
    centerZ: routeEnd.z + Math.cos(heading) * centerOffset,
    heading,
  }
}

export const getSummitParkingLocalCoordinates = (x: number, z: number, layout: SummitParkingLayout) => {
  const dx = x - layout.centerX
  const dz = z - layout.centerZ
  return {
    x: dx * Math.cos(layout.heading) - dz * Math.sin(layout.heading),
    z: dx * Math.sin(layout.heading) + dz * Math.cos(layout.heading),
  }
}

export const isInsideSummitParkingFootprint = (
  x: number,
  z: number,
  _layout: SummitParkingLayout,
  marginMeters = 0,
) => {
  if (x < parkingBounds.minX - marginMeters || x > parkingBounds.maxX + marginMeters
    || z < parkingBounds.minZ - marginMeters || z > parkingBounds.maxZ + marginMeters) return false
  let inside = false
  for (let i = 0; i < SUMMIT_PARKING_OUTLINE.length; i++) {
    const [ax, az] = SUMMIT_PARKING_OUTLINE[i]
    const [bx, bz] = SUMMIT_PARKING_OUTLINE[(i + 1) % SUMMIT_PARKING_OUTLINE.length]
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside
    const dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    if (Math.hypot(x - ax - t * dx, z - az - t * dz) <= marginMeters) return true
  }
  return inside
}

export const createTreeClearanceRouteIndex = (points: readonly RoadPoint[]): RouteSegmentIndexNode => createRouteSegmentIndex(points)

export const shouldKeepForestTree = (
  x: number,
  z: number,
  treeScale: number,
  points: readonly RoadPoint[],
  routeSegmentIndex: RouteSegmentIndexNode,
  parkingLayout: SummitParkingLayout,
  allowCanopyOverRoad = false,
) => {
  const projection = getNearestRouteProjection(x, z, points, routeSegmentIndex)
  const canopyRadiusMeters = treeScale * 1.2
  // 画像で路端に樹冠が見える場合も、幹は舗装端の外側に置く。
  const roadClearanceMeters = getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2
    + (allowCanopyOverRoad ? 0.85 : canopyRadiusMeters)

  return !isNearMappedRoadArea(x, z, 0.35)
    && projection.nearestDistance >= roadClearanceMeters
    && !isInsideSummitParkingFootprint(x, z, parkingLayout, canopyRadiusMeters)
    && !isNearRoadsideParking(x, z, canopyRadiusMeters)
    && !isNearRoadsidePullout(x, z, canopyRadiusMeters)
    && !isInsideDigitalTowerSite(x, z, canopyRadiusMeters)
}
