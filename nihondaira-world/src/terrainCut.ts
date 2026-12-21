import { getRoadSurfaceWidthAtDistance, WORLD_CONFIG } from './constants'
import type { RoadPoint } from './route'

export const getTerrainRoadCutDistance = (distanceMeters: number) =>
  getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + WORLD_CONFIG.terrainRoadCutMargin - WORLD_CONFIG.terrainRoadCutOverlap

export const getTerrainCutFraction = (firstClearance: number, secondClearance: number) =>
  firstClearance / (firstClearance - secondClearance)

// 道路の端では最近傍距離による円形の切り抜きを端面で止める。
export const getTerrainCutClearance = (
  x: number, z: number, points: readonly RoadPoint[], ground: { distanceToRoad: number; distanceMeters: number },
) => {
  const station = ground.distanceMeters
  let clearance = ground.distanceToRoad - getTerrainRoadCutDistance(station)
  const first = points[0], last = points[points.length - 1]
  const cap = (end: RoadPoint, neighbour: RoadPoint) => {
    const dx = neighbour.x - end.x, dz = neighbour.z - end.z, length = Math.hypot(dx, dz) || 1
    return -((x - end.x) * dx + (z - end.z) * dz) / length
  }
  // 端から十分離れた断面では通常の道路回廊をそのまま使う。
  if (station - first.distanceMeters < 20) {
    clearance = Math.max(clearance, station === first.distanceMeters ? cap(first, points[1]) : first.distanceMeters - station)
  }
  if (last.distanceMeters - station < 20) {
    clearance = Math.max(clearance, station === last.distanceMeters ? cap(last, points[points.length - 2]) : station - last.distanceMeters)
  }
  return clearance
}
