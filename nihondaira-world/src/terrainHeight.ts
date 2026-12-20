import { getRoadSurfaceWidthAtDistance } from './constants'
import type { RoadPoint } from './route'
import { getHillsideTerrainRise } from './terrainHillside'
import { getTerrainReferenceHeight } from './terrainReferenceHeight'
import { getShizuokaGroundHeight, getShizuokaRoadsideGroundHeight, getShizuokaTerrainRelief } from './shizuokaTerrain'
import { getTunnelTerrainHeight, isTunnelTerrainInfluence } from './tunnelTerrain'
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
  const relief = getShizuokaTerrainRelief(x, z, points, nearestDistanceMeters, nearestDistance, roadHalfWidth)
  let height = getTerrainReferenceHeight(x, z, points, nearestHeight, nearestDistance, roadHalfWidth) - 0.08 - falloff + rolling
    + hillside + relief
  if (isTunnelTerrainInfluence(nearestDistanceMeters, nearestDistance)) {
    const ground = getShizuokaRoadsideGroundHeight(x, z) ?? getShizuokaGroundHeight(x, z)
    height = getTunnelTerrainHeight(height, nearestHeight, nearestDistanceMeters, nearestDistance, ground)
  }
  return {
    height,
    distanceToRoad: nearestDistance,
    distanceMeters: nearestDistanceMeters,
  }
}

