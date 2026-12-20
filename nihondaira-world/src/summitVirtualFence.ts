import { GUARDRAIL_GEOMETRY, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS } from './roadFixtures'
import { getGuardrailCenter } from './guardrailGeometry'
import { SUMMIT_VIRTUAL_FENCE_PATH } from './summitRoadSurfaceData'
import { createRouteSegmentIndex } from './routeSpatialIndex'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import type { RoadPoint } from './route'

const FROM = 6634, TO = 6662, SIDE = 1

export const isSummitVirtualFenceStation = (station: number, side: number) =>
  side === SIDE && station > FROM && station < TO

// 山頂の重なった舗装面を横切らないよう、統合舗装の外周から2m離した線を使う。
export const getSummitVirtualFencePath = (points: readonly RoadPoint[]) => {
  const index = createRouteSegmentIndex(points)
  const samples: { x: number; z: number; distance: number }[] = []
  let distance = 0
  for (let i = 1; i < SUMMIT_VIRTUAL_FENCE_PATH.length; i++) {
    const [ax, az] = SUMMIT_VIRTUAL_FENCE_PATH[i - 1], [bx, bz] = SUMMIT_VIRTUAL_FENCE_PATH[i]
    const length = Math.hypot(bx - ax, bz - az), count = Math.max(1, Math.ceil(length))
    for (let j = 0; j < count; j++) {
      const t = j / count
      samples.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, distance: distance + length * t })
    }
    distance += length
  }
  const [x, z] = SUMMIT_VIRTUAL_FENCE_PATH[SUMMIT_VIRTUAL_FENCE_PATH.length - 1]
  samples.push({ x, z, distance })
  const ground = (x: number, z: number) => {
    const terrain = getTerrainHeight(x, z, points, index)
    return getTerrainPlacementHeight(x, z, points, index, terrain) + GUARDRAIL_GEOMETRY.beamCenterHeightMeters
  }
  const endAt = (station: number) => {
    const i = points.findIndex(p => Math.abs(p.distanceMeters - station) < 1e-7)
    if (i < 0) throw new Error('山頂仮想柵の接続断面がありません')
    return getGuardrailCenter(points, i, SIDE, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS)
  }
  const start = endAt(FROM), end = endAt(TO)
  const first = samples[0], last = samples[samples.length - 1]
  const startCorrection = start.y - ground(first.x, first.z), endCorrection = end.y - ground(last.x, last.z)
  return samples.map(p => {
    const fade = (v: number) => { const t = Math.max(0, Math.min(1, v / 2)); return 1 - t * t * (3 - 2 * t) }
    return { x: p.x, z: p.z, y: ground(p.x, p.z)
      + startCorrection * fade(p.distance) + endCorrection * fade(distance - p.distance) }
  })
}
