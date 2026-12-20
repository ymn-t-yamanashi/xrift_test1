import { createRouteSegmentIndex, type RouteSegmentIndexNode, type RouteSegmentPoint } from './routeSpatialIndex'
import { WORLD_CONFIG } from './constants'

interface HeightRoute { points: readonly RouteSegmentPoint[]; index: RouteSegmentIndexNode }
const routes = new WeakMap<readonly RouteSegmentPoint[], HeightRoute>()
const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

const getHeightRoute = (points: readonly RouteSegmentPoint[]) => {
  const cached = routes.get(points)
  if (cached) return cached
  const sampled = [points[0]]
  for (const point of points) {
    if (point.distanceMeters - sampled[sampled.length - 1].distanceMeters >= 5) sampled.push(point)
  }
  if (sampled[sampled.length - 1] !== points[points.length - 1]) sampled.push(points[points.length - 1])
  const route = { points: sampled, index: createRouteSegmentIndex(sampled) }
  routes.set(points, route)
  return route
}

const boundsDistanceSquared = (x: number, z: number, node: RouteSegmentIndexNode) => {
  const dx = Math.max(node.minX - x, 0, x - node.maxX)
  const dz = Math.max(node.minZ - z, 0, z - node.maxZ)
  return dx * dx + dz * dz
}

// 道路から離れた地点では近い区間の高さを距離に応じて連続的に補間する。
export const getTerrainReferenceHeight = (
  x: number, z: number, points: readonly RouteSegmentPoint[],
  nearestHeight: number, nearestDistance: number, roadHalfWidth: number,
) => {
  const shoulderBlend = Math.max(0, Math.min(1,
    (nearestDistance - roadHalfWidth - WORLD_CONFIG.terrainRoadCutMargin) / 10))
  if (shoulderBlend === 0) return nearestHeight
  const route = getHeightRoute(points)
  const transition = Math.max(12, Math.min(80, nearestDistance * 0.25))
  const limitSquared = (nearestDistance + transition) ** 2
  let weightedHeight = 0, weightedHeightSquared = 0, totalWeight = 0
  const visit = (node: RouteSegmentIndexNode) => {
    if (boundsDistanceSquared(x, z, node) >= limitSquared) return
    if (node.segmentIndices) {
      for (const i of node.segmentIndices) {
        const a = route.points[i], b = route.points[i + 1]
        const dx = b.x - a.x, dz = b.z - a.z
        const length = dx * dx + dz * dz
        const t = length ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / length)) : 0
        const ex = x - a.x - dx * t, ez = z - a.z - dz * t
        const distance = ex * ex + ez * ez
        if (distance < limitSquared) {
          const gap = Math.max(0, Math.sqrt(distance) - nearestDistance)
          const weight = Math.max(0, 1 - gap / transition) ** 4
          const height = a.y + (b.y - a.y) * t
          weightedHeight += height * weight
          weightedHeightSquared += height * height * weight
          totalWeight += weight
        }
      }
    } else {
      if (node.left) visit(node.left)
      if (node.right) visit(node.right)
    }
  }
  visit(route.index)
  if (totalWeight === 0) return nearestHeight
  const originalProtection = shoulderBlend * shoulderBlend * (3 - 2 * shoulderBlend)
  // 折返しで高低差のある道路が近接すると、最近傍の切替で地表に段差ができる。
  // 路肩の外側だけで高さの分散に応じて補間を早める。
  const mean = weightedHeight / totalWeight
  const deviation = Math.sqrt(Math.max(0, weightedHeightSquared / totalWeight - mean * mean))
  const fold = smooth((deviation - 0.75) / 1.75)
    * smooth((nearestDistance - roadHalfWidth - WORLD_CONFIG.terrainRoadCutMargin) / 2)
  const protection = originalProtection + (1 - originalProtection) * fold
  return nearestHeight + (mean - nearestHeight) * protection
}
