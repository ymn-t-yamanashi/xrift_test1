import { GUARDRAIL_GEOMETRY, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS } from './roadFixtures'
import { getGuardrailCenter } from './guardrailGeometry'
import { SUMMIT_VIRTUAL_FENCE_PATH, SUMMIT_VIRTUAL_FENCE_OPPOSITE_PATH } from './summitRoadSurfaceData'
import { getRouteSegmentIndex } from './routeSpatialIndex'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import type { RoadPoint } from './route'
import { SUMMIT_VIRTUAL_FENCE_FROM as FROM, SUMMIT_VIRTUAL_FENCE_TO as TO } from './summitRoadRange'

export type SummitVirtualFencePoint = { x: number; z: number; y: number }
type FenceSample = { x: number; z: number; distance: number }

export const isSummitVirtualFenceStation = (station: number, side: number) =>
  (side === -1 || side === 1) && station > FROM && station < TO

const pathCache = new WeakMap<readonly RoadPoint[], Map<number, SummitVirtualFencePoint[]>>()
const pathsBeingWarmed = new WeakSet<readonly RoadPoint[]>()

const getCachedPaths = (points: readonly RoadPoint[]) => {
  let cache = pathCache.get(points)
  if (!cache) {
    cache = new Map()
    pathCache.set(points, cache)
  }
  return cache
}

const getSamples = (side: number) => {
  const path = side === 1 ? SUMMIT_VIRTUAL_FENCE_PATH : SUMMIT_VIRTUAL_FENCE_OPPOSITE_PATH
  const samples: FenceSample[] = []
  let distance = 0
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i]
    const length = Math.hypot(bx - ax, bz - az), count = Math.max(1, Math.ceil(length))
    for (let j = 0; j < count; j++) {
      const t = j / count
      samples.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, distance: distance + length * t })
    }
    distance += length
  }
  const [x, z] = path[path.length - 1]
  samples.push({ x, z, distance })
  return { samples, distance }
}

const createGroundReader = (points: readonly RoadPoint[]) => {
  const index = getRouteSegmentIndex(points)
  return (x: number, z: number) => {
    const terrain = getTerrainHeight(x, z, points, index)
    return getTerrainPlacementHeight(x, z, points, index, terrain) + GUARDRAIL_GEOMETRY.beamCenterHeightMeters
  }
}

const makePath = (points: readonly RoadPoint[], side: number, samples: readonly FenceSample[], distance: number,
  groundHeights: readonly number[]) => {
  const endAt = (station: number) => {
    const i = points.findIndex(p => Math.abs(p.distanceMeters - station) < 1e-7)
    if (i < 0) throw new Error('山頂仮想柵の接続断面がありません')
    return getGuardrailCenter(points, i, side, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS)
  }
  const startCorrection = endAt(FROM).y - groundHeights[0]
  const endCorrection = endAt(TO).y - groundHeights[groundHeights.length - 1]
  const fade = (value: number) => {
    const t = Math.max(0, Math.min(1, value / 2))
    return 1 - t * t * (3 - 2 * t)
  }
  return samples.map((sample, i) => ({
    x: sample.x,
    z: sample.z,
    y: groundHeights[i] + startCorrection * fade(sample.distance) + endCorrection * fade(distance - sample.distance),
  }))
}

const buildPath = (points: readonly RoadPoint[], side: number) => {
  const { samples, distance } = getSamples(side)
  const readGround = createGroundReader(points)
  const heights = samples.map(sample => readGround(sample.x, sample.z))
  return makePath(points, side, samples, distance, heights)
}

// 山頂の重なった舗装面を横切らないよう、統合舗装の外周から2m離した線を使う。
export const getSummitVirtualFencePath = (points: readonly RoadPoint[], side: number) => {
  const cache = getCachedPaths(points)
  const cached = cache.get(side)
  if (cached) return cached
  const path = buildPath(points, side)
  cache.set(side, path)
  return path
}

// 地形追従点をフレーム単位で少量ずつ計算し、頂上到達前に同期生成を済ませる。
export const prewarmSummitVirtualFencePaths = (points: readonly RoadPoint[]) => {
  if (typeof window === 'undefined' || pathsBeingWarmed.has(points)) return
  const cache = getCachedPaths(points)
  if (cache.has(-1) && cache.has(1)) return
  pathsBeingWarmed.add(points)

  const sides = ([-1, 1] as const).filter(side => !cache.has(side))
  let sideIndex = 0
  let current = getSamples(sides[sideIndex])
  let groundHeights: number[] = []
  let sampleIndex = 0
  let readGround = createGroundReader(points)

  const runSlice = () => {
    const stopAt = Math.min(sampleIndex + 2, current.samples.length)
    for (; sampleIndex < stopAt; sampleIndex++) {
      const sample = current.samples[sampleIndex]
      groundHeights.push(readGround(sample.x, sample.z))
    }
    if (sampleIndex < current.samples.length) {
      window.requestAnimationFrame(runSlice)
      return
    }

    cache.set(sides[sideIndex], makePath(points, sides[sideIndex], current.samples, current.distance, groundHeights))
    sideIndex++
    if (sideIndex >= sides.length) return
    current = getSamples(sides[sideIndex])
    groundHeights = []
    sampleIndex = 0
    readGround = createGroundReader(points)
    window.requestAnimationFrame(runSlice)
  }

  window.requestAnimationFrame(runSlice)
}
