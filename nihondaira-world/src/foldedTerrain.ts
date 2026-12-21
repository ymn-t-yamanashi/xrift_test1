import { createRouteSegmentIndex, type RouteSegmentIndexNode, type RouteSegmentPoint } from './routeSpatialIndex'
import { SHIZUOKA_ROAD_ELEVATION_DATUM } from './shizuokaRoadProfile'
import { getShizuokaGroundHeight, getShizuokaRoadsideGroundHeight } from './shizuokaTerrain'
import { WORLD_CONFIG } from './constants'

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}
const sampledRoutes = new WeakMap<readonly RouteSegmentPoint[], {
  points: RouteSegmentPoint[]; index: RouteSegmentIndexNode
}>()
const getSampledRoute = (points: readonly RouteSegmentPoint[]) => {
  const cached = sampledRoutes.get(points)
  if (cached) return cached
  const sampled = [points[0]]
  for (const p of points) {
    if (p.distanceMeters - sampled[sampled.length - 1].distanceMeters >= 5) sampled.push(p)
  }
  if (sampled[sampled.length - 1] !== points[points.length - 1]) sampled.push(points[points.length - 1])
  const route = { points: sampled, index: createRouteSegmentIndex(sampled) }
  sampledRoutes.set(points, route)
  return route
}

// 離れた駅程の道路が近い場所では、片側の断面補正を徐々に抑える。
export const getNonlocalRoadClearanceWeight = (
  x: number, z: number, points: readonly RouteSegmentPoint[], distance: number, station: number,
) => {
  const route = getSampledRoute(points), radius = distance + 8
  let weight = 1
  const visit = (node: RouteSegmentIndexNode) => {
    const dx = Math.max(node.minX - x, 0, x - node.maxX), dz = Math.max(node.minZ - z, 0, z - node.maxZ)
    if (dx * dx + dz * dz >= radius * radius || weight === 0) return
    if (!node.segmentIndices) {
      if (node.left) visit(node.left)
      if (node.right) visit(node.right)
      return
    }
    for (const i of node.segmentIndices) {
      const a = route.points[i], b = route.points[i + 1], vx = b.x - a.x, vz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1)))
      const s = a.distanceMeters + (b.distanceMeters - a.distanceMeters) * t
      if (Math.abs(s - station) <= 60) continue
      const gap = Math.hypot(x - a.x - vx * t, z - a.z - vz * t) - distance
      weight = Math.min(weight, smooth((gap - 1) / 7))
    }
  }
  visit(route.index)
  return weight
}

// 高低差のある折返しの間では公開地表を使い、道路と路肩の近くは維持する。
export const getFoldedTerrainHeight = (
  x: number, z: number, points: readonly RouteSegmentPoint[], distance: number,
  station: number, nearestHeight: number, roadHalfWidth: number, existing: number,
) => {
  const edge = smooth((distance - roadHalfWidth - WORLD_CONFIG.terrainRoadCutMargin) / 2)
    * (1 - smooth((distance - 28) / 12))
  if (edge === 0 || points.length < 2) return existing
  const route = getSampledRoute(points), radius = distance + 12
  let fold = 0, stationSum = 0, weightSum = 0
  const visit = (node: RouteSegmentIndexNode) => {
    const dx = Math.max(node.minX - x, 0, x - node.maxX), dz = Math.max(node.minZ - z, 0, z - node.maxZ)
    if (dx * dx + dz * dz >= radius * radius) return
    if (!node.segmentIndices) {
      if (node.left) visit(node.left)
      if (node.right) visit(node.right)
      return
    }
    for (const i of node.segmentIndices) {
      const a = route.points[i], b = route.points[i + 1], vx = b.x - a.x, vz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1)))
      const d = Math.hypot(x - a.x - vx * t, z - a.z - vz * t)
      if (d >= radius) continue
      const s = a.distanceMeters + (b.distanceMeters - a.distanceMeters) * t
      const h = a.y + (b.y - a.y) * t
      const gap = Math.max(0, d - distance)
      const w = (1 - gap / 12) ** 4
      stationSum += s * w
      weightSum += w
      if (Math.abs(s - station) > 40) {
        fold = Math.max(fold, smooth((Math.abs(h - nearestHeight) - 3) / 3)
          * (1 - smooth((gap - 4) / 8)))
      }
    }
  }
  visit(route.index)
  if (fold === 0 || weightSum === 0) return existing
  const raw = getShizuokaRoadsideGroundHeight(x, z) ?? getShizuokaGroundHeight(x, z)
  if (raw === null) return existing
  const datum = SHIZUOKA_ROAD_ELEVATION_DATUM
  const target = raw - datum.originMeters + datum.endCorrectionMeters * (stationSum / weightSum) / datum.lengthMeters
  return existing + (target - existing) * edge * fold
}
