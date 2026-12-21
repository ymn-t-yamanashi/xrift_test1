import { isNearMappedRoadArea } from './mappedRoadArea'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { isInsideDigitalTowerSite } from './digitalTower'
import { SUMMIT_PARKING_PROTOTYPE } from './roadFixtures'
import { isNearRoadsideParking } from './roadsideParking'
import { isNearRoadsidePullout } from './roadsidePullout'
import { createRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import type { RoadPoint } from './route'

export interface SummitParkingLayout {
  centerX: number
  centerY: number
  centerZ: number
  heading: number
  widthMeters: number
  depthMeters: number
}

export const getSummitParkingLayout = (points: readonly RoadPoint[]): SummitParkingLayout => {
  const routeEnd = points[points.length - 1]
  const previous = points[points.length - 2]
  const heading = Math.atan2(routeEnd.x - previous.x, routeEnd.z - previous.z)
  const centerOffset = SUMMIT_PARKING_PROTOTYPE.centerOffsetFromRouteEndMeters

  return {
    centerX: routeEnd.x + Math.sin(heading) * centerOffset,
    centerY: routeEnd.y,
    centerZ: routeEnd.z + Math.cos(heading) * centerOffset,
    heading,
    widthMeters: SUMMIT_PARKING_PROTOTYPE.widthMeters,
    depthMeters: SUMMIT_PARKING_PROTOTYPE.depthMeters,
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
  layout: SummitParkingLayout,
  marginMeters = 0,
) => {
  const local = getSummitParkingLocalCoordinates(x, z, layout)
  return Math.abs(local.x) <= layout.widthMeters / 2 + marginMeters
    && Math.abs(local.z) <= layout.depthMeters / 2 + marginMeters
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
