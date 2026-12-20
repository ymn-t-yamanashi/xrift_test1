import { getRoadSurfaceWidthAtDistance } from './constants'
import type { RoadPoint } from './route'
import { getHillsideGroundWeight, getHillsideTerrainRise } from './terrainHillside'
import { getTerrainReferenceHeight } from './terrainReferenceHeight'
import { getShizuokaGroundHeight, getShizuokaRoadsideGroundHeight, getShizuokaReliefInputs, getShizuokaTerrainRelief } from './shizuokaTerrain'
import { getTunnelTerrainHeight, isTunnelTerrainInfluence } from './tunnelTerrain'
import { getNearestRouteProjection, type createRouteSegmentIndex } from './routeSpatialIndex'
import { getSummitTerrainHeight } from './summitTerrain'
import { getFoldedTerrainHeight } from './foldedTerrain'

export const getTerrainHeight = (
  x: number,
  z: number,
  points: readonly RoadPoint[],
  routeSegmentIndex: ReturnType<typeof createRouteSegmentIndex>,
) => {
  const { nearestDistance, nearestHeight, nearestDistanceMeters, signedLateralDistance } = getNearestRouteProjection(x, z, points, routeSegmentIndex)

  const roadHalfWidth = getRoadSurfaceWidthAtDistance(nearestDistanceMeters) / 2
  const roadEdgeDistance = Math.max(0, nearestDistance - roadHalfWidth)
  const falloff = Math.min(roadEdgeDistance * 0.025, 14)
  const rolling = (Math.sin(x * 0.012) * 0.35 + Math.cos(z * 0.016) * 0.3)
    * Math.min(roadEdgeDistance / 8, 1)
  const hillside = getHillsideTerrainRise(x, z, points, nearestDistance, roadHalfWidth)
  const relief = getShizuokaTerrainRelief(x, z, points, nearestDistanceMeters, nearestDistance, roadHalfWidth)
  let height = getTerrainReferenceHeight(x, z, points, nearestHeight, nearestDistance, roadHalfWidth) - 0.08 - falloff + rolling
    + hillside + relief
  const groundWeight = getHillsideGroundWeight(nearestDistanceMeters, signedLateralDistance, roadHalfWidth)
  if (groundWeight > 0 && getShizuokaGroundHeight(x, z) !== null) {
    const { rawRelief } = getShizuokaReliefInputs(x, z, points, nearestDistanceMeters, nearestDistance, roadHalfWidth)
    height += (rawRelief - hillside - relief) * groundWeight
  }
  if (isTunnelTerrainInfluence(nearestDistanceMeters, nearestDistance)) {
    const ground = getShizuokaRoadsideGroundHeight(x, z) ?? getShizuokaGroundHeight(x, z)
    height = getTunnelTerrainHeight(height, nearestHeight, nearestDistanceMeters, nearestDistance, ground)
  }
  height = getFoldedTerrainHeight(x, z, points, nearestDistance, nearestDistanceMeters, nearestHeight, roadHalfWidth, height)
  height = getSummitTerrainHeight(x, z, points, nearestDistance, roadHalfWidth, height)
  return {
    height,
    distanceToRoad: nearestDistance,
    distanceMeters: nearestDistanceMeters,
  }
}

