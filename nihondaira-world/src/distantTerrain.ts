import { SHIZUOKA_TERRAIN_GRID } from './shizuokaTerrainData'
import { SHIZUOKA_ROAD_ELEVATION_DATUM } from './shizuokaRoadProfile'
import { getShizuokaGroundHeight } from './shizuokaTerrain'
import type { RouteSegmentPoint } from './routeSpatialIndex'

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

export const DISTANT_TERRAIN_START_METERS = 80
export const DISTANT_TERRAIN_FULL_METERS = 200

// 道路周辺は維持し、遠方を公開地表の標高へ滑らかにつなぐ。
export const getDistantTerrainHeight = (
  x: number, z: number, points: readonly RouteSegmentPoint[], distanceToRoad: number, existing: number,
) => {
  if (distanceToRoad <= DISTANT_TERRAIN_START_METERS || points.length < 2) return existing
  const ground = getShizuokaGroundHeight(x, z)
  if (ground === null) return existing
  const grid = SHIZUOKA_TERRAIN_GRID
  const edge = Math.min(x - grid.minX, z - grid.minZ,
    grid.minX + (grid.width - 1) * grid.step - x, grid.minZ + (grid.height - 1) * grid.step - z)
  const weight = smooth((distanceToRoad - DISTANT_TERRAIN_START_METERS)
    / (DISTANT_TERRAIN_FULL_METERS - DISTANT_TERRAIN_START_METERS)) * smooth(edge / 10)
  if (weight === 0) return existing
  const start = points[0], end = points[points.length - 1]
  const dx = end.x - start.x, dz = end.z - start.z
  // 駅程の最近傍切替による段差を避け、平面上で連続する補正を使う。
  const progress = Math.max(0, Math.min(1, ((x - start.x) * dx + (z - start.z) * dz) / (dx * dx + dz * dz || 1)))
  const datum = SHIZUOKA_ROAD_ELEVATION_DATUM
  const target = ground - datum.originMeters + datum.endCorrectionMeters * progress
  return existing + (target - existing) * weight
}
