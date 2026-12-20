import { getRoadSurfaceWidthAtDistance } from './constants'
import type { RoadPoint } from './route'
import { getHillsideTerrainRise } from './terrainHillside'
import { getTerrainReferenceHeight } from './terrainReferenceHeight'
import { getDemTerrainHeight } from './terrainDem'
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
  const hillside = getHillsideTerrainRise(x, z, points, nearestDistance, roadHalfWidth)
  const demHeight = getDemTerrainHeight(x, z)
  const t = Math.max(0, Math.min(1, (roadEdgeDistance - 5) / 45))
  const blend = t * t * (3 - 2 * t)
  const legacy = demHeight !== undefined && blend === 1 ? 0
    : getTerrainReferenceHeight(x, z, points, nearestHeight, nearestDistance, roadHalfWidth) - falloff + rolling
  const ground = demHeight === undefined ? legacy : legacy * (1 - blend) + demHeight * blend
  return {
    height: ground - 0.08 + hillside,
    distanceToRoad: nearestDistance,
    distanceMeters: nearestDistanceMeters,
  }
}

