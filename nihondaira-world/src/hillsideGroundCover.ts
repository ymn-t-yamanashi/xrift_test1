import { Matrix4, Quaternion, Vector3 } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { ESTIMATED_HILLSIDES, getHillsideStrength } from './terrainHillside'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import type { RoadPoint } from './route'

const variation = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 4.23) * 43758.5453
  return value - Math.floor(value)
}

export interface HillsideGrassPatch {
  x: number; y: number; z: number
  station: number; side: number; edge: number
  slopeX: number; slopeZ: number
  scale: number; yaw: number; shade: number
}

// 既存斜面の森林・未分類部分に草株を配置する。畑と道路は除外する。
export const createHillsideGrassPatches = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  getGround: (x: number, z: number, scale: number) => number | null,
  isVegetationClear: (x: number, z: number) => boolean,
): HillsideGrassPatch[] => {
  const patches: HillsideGrassPatch[] = []
  for (const section of ESTIMATED_HILLSIDES) {
    for (let station = section.fromMeters + 1; station < section.toMeters - 1; station += 1.5) {
      for (let edge = 3.2; edge < 38; edge += 1.4) {
        const seed = station * 13.7 + edge * 31.1 + section.side * 127
        const s = station + (variation(seed + 1) - 0.5) * 1.2
        const e = edge + (variation(seed + 2) - 0.5) * 1.1
        const patch = 0.66 + 0.18 * Math.sin(s / 7 + e / 3) + 0.12 * Math.cos(s / 3.7 - e / 5)
        if (variation(seed + 3) > patch * getHillsideStrength(s, section.side)) continue
        const p = getRoadRenderPointAtDistance(s, points), n = getRoadCorridorNormalAtDistance(points, s)
        const lateral = (getRoadSurfaceWidthAtDistance(s) / 2 + e) * section.side
        const x = p.x + n.x * lateral, z = p.z + n.z * lateral
        const q = getNearestRouteProjection(x, z, points, index)
        const actualEdge = q.nearestDistance - getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2
        if (Math.abs(q.nearestDistanceMeters - s) > 4 || Math.sign(q.signedLateralDistance) !== section.side
          || actualEdge < 2.8 || !isVegetationClear(x, z)) continue
        const scale = 0.85 + variation(seed + 4) * 0.5
        const y = getGround(x, z, scale)
        if (y === null) continue
        const delta = 0.35
        const east = getGround(x + delta, z, scale), west = getGround(x - delta, z, scale)
        const south = getGround(x, z + delta, scale), north = getGround(x, z - delta, scale)
        if (east === null || west === null || south === null || north === null) continue
        const slopeX = (east - west) / (2 * delta), slopeZ = (south - north) / (2 * delta)
        const slope = Math.hypot(slopeX, slopeZ)
        if (slope < 0.12 || slope > 1.8) continue
        patches.push({ x, y: y - 0.06, z, station: q.nearestDistanceMeters, side: section.side,
          edge: actualEdge, slopeX, slopeZ, scale, yaw: variation(seed + 5) * Math.PI * 2,
          shade: 0.76 + variation(seed + 6) * 0.24 })
      }
    }
  }
  return patches
}

// 根元は斜面に沿わせ、葉の伸びる方向は重力方向にも寄せる。
export const getHillsideGrassMatrix = (patch: HillsideGrassPatch) => {
  const up = new Vector3(0, 1, 0)
  const normal = new Vector3(-patch.slopeX, 1, -patch.slopeZ).normalize()
  const tilt = new Quaternion().slerp(new Quaternion().setFromUnitVectors(up, normal), 0.7)
  const yaw = new Quaternion().setFromAxisAngle(up, patch.yaw)
  return new Matrix4().compose(new Vector3(patch.x, patch.y, patch.z), tilt.multiply(yaw),
    new Vector3(patch.scale, patch.scale, patch.scale))
}
