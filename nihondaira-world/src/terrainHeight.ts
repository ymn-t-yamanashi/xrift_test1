import { getRoadSurfaceWidthAtDistance } from './constants'
import type { RoadPoint } from './route'
import { getHillsideTerrainRise } from './terrainHillside'
import { getTerrainReferenceHeight } from './terrainReferenceHeight'
import { getNearestRouteProjection, type createRouteSegmentIndex } from './routeSpatialIndex'

export const getTerrainHeight = (
  x: number,
  z: number,
  points: readonly RoadPoint[],
  routeSegmentIndex: ReturnType<typeof createRouteSegmentIndex>,
) => {
  const { nearestDistance, nearestHeight, nearestDistanceMeters } = getNearestRouteProjection(x, z, points, routeSegmentIndex)

  const roadHalfWidth = getRoadSurfaceWidthAtDistance(nearestDistanceMeters) / 2
  const roadEdgeDistance = Math.max(0, nearestDistance - roadHalfWidth)
  const falloff = Math.min(roadEdgeDistance * 0.025, 14)
  const rolling = (Math.sin(x * 0.012) * 0.35 + Math.cos(z * 0.016) * 0.3)
    * Math.min(roadEdgeDistance / 8, 1)
  return {
    height: getTerrainReferenceHeight(x, z, points, routeSegmentIndex, nearestHeight, nearestDistance, roadHalfWidth) - 0.08 - falloff + rolling
      + getHillsideTerrainRise(x, z, points, nearestDistance, roadHalfWidth),
    distanceToRoad: nearestDistance,
    distanceMeters: nearestDistanceMeters,
  }
}

