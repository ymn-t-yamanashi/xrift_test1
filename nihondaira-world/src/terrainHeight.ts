import { getRoadSurfaceWidthAtDistance } from './constants'
import type { RoadPoint } from './route'
import { getNearestRouteProjection, type createRouteSegmentIndex } from './routeSpatialIndex'

export const getTerrainHeight = (
  x: number,
  z: number,
  points: readonly RoadPoint[],
  routeSegmentIndex: ReturnType<typeof createRouteSegmentIndex>,
) => {
  const { nearestDistance, nearestHeight, nearestDistanceMeters } = getNearestRouteProjection(x, z, points, routeSegmentIndex)

  const roadEdgeDistance = Math.max(0, nearestDistance - getRoadSurfaceWidthAtDistance(nearestDistanceMeters) / 2)
  const falloff = Math.min(roadEdgeDistance * 0.025, 14)
  const rolling = (Math.sin(x * 0.012) * 0.35 + Math.cos(z * 0.016) * 0.3)
    * Math.min(roadEdgeDistance / 8, 1)
  return {
    height: nearestHeight - 0.08 - falloff + rolling,
    distanceToRoad: nearestDistance,
    distanceMeters: nearestDistanceMeters,
  }
}

