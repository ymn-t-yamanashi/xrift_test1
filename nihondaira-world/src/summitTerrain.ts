import { SHIZUOKA_ROAD_ELEVATION_DATUM } from './shizuokaRoadProfile'
import { getShizuokaGroundHeight, getShizuokaRoadsideGroundHeight } from './shizuokaTerrain'
import { createRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentPoint } from './routeSpatialIndex'

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

const regions = new WeakMap<readonly RouteSegmentPoint[], {
  approach: readonly RouteSegmentPoint[]
  summit: readonly RouteSegmentPoint[]
  approachIndex: ReturnType<typeof createRouteSegmentIndex>
  summitIndex: ReturnType<typeof createRouteSegmentIndex>
  minX: number; maxX: number; minZ: number; maxZ: number
}>()

const getRegions = (points: readonly RouteSegmentPoint[]) => {
  const cached = regions.get(points)
  if (cached) return cached
  const sample = (from: number, to: number) => {
    const result: RouteSegmentPoint[] = []
    let end: RouteSegmentPoint | undefined
    for (const p of points) {
      if (p.distanceMeters < from || p.distanceMeters > to) continue
      end = p
      if (!result.length || p.distanceMeters - result[result.length - 1].distanceMeters >= 5) result.push(p)
    }
    if (end && result[result.length - 1] !== end) result.push(end)
    return result
  }
  const approach = sample(6040, 6380), summit = sample(6450, Infinity)
  const region = {
    approach, summit, approachIndex: createRouteSegmentIndex(approach), summitIndex: createRouteSegmentIndex(summit),
    minX: Math.min(...summit.map(p => p.x)) - 150, maxX: Math.max(...summit.map(p => p.x)) + 150,
    minZ: Math.min(...summit.map(p => p.z)) - 150, maxZ: Math.max(...summit.map(p => p.z)) + 150,
  }
  regions.set(points, region)
  return region
}

// 道路の折返しでも連続するよう、区間への平面距離で接続の重みを決める。
export const getSummitTerrainWeight = (
  x: number, z: number, points: readonly RouteSegmentPoint[], distanceToRoad: number, roadHalfWidth: number,
) => {
  const edge = smooth((distanceToRoad - roadHalfWidth - 8) / 27)
    * (1 - smooth((distanceToRoad - 100) / 50))
  if (edge === 0 || points.length < 2 || points[0].distanceMeters > 6040
    || points[points.length - 1].distanceMeters < 6455) return 0
  const region = getRegions(points)
  if (x < region.minX || x > region.maxX || z < region.minZ || z > region.maxZ) return 0
  const approachDistance = getNearestRouteProjection(x, z, region.approach, region.approachIndex).nearestDistance
  const summitDistance = getNearestRouteProjection(x, z, region.summit, region.summitIndex).nearestDistance
  const along = smooth(approachDistance / Math.max(1, approachDistance + summitDistance))
  // 既存の擁壁と斜面の周囲を保護する。
  return edge * along * smooth((approachDistance - 15) / 40) * (1 - smooth((summitDistance - 100) / 50))
}

export const getSummitTerrainHeight = (
  x: number, z: number, points: readonly RouteSegmentPoint[], distanceToRoad: number, roadHalfWidth: number, existing: number,
) => {
  const weight = getSummitTerrainWeight(x, z, points, distanceToRoad, roadHalfWidth)
  if (weight === 0) return existing
  const ground = getShizuokaRoadsideGroundHeight(x, z) ?? getShizuokaGroundHeight(x, z)
  if (ground === null) return existing
  // 山頂域に同じ補正値を使い、折返しの最近傍区間切替による段差を避ける。
  const datum = SHIZUOKA_ROAD_ELEVATION_DATUM
  const target = ground - datum.originMeters + datum.endCorrectionMeters
  return existing + (target - existing) * weight
}
