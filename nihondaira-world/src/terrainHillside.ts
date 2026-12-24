import { getRoadSurfaceWidthAtDistance } from './constants'
import type { RoadPoint } from './route'
import { getRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'

// 実景で擁壁が見える側にだけ設ける斜面。幅・高さ・端部は測量値ではない。
export const STONE_WALL_HILLSIDE = { fromMeters: 6040, toMeters: 6380, side: 1, endBlendMeters: 35, riseMeters: 12, bankRiseMeters: 1.8 } as const

export const ESTIMATED_HILLSIDES = [
  { fromMeters: 3160, toMeters: 3250, side: -1, endBlendMeters: 15, riseMeters: 9, bankRiseMeters: 0, backfillRiseMeters: 1.8 },
  STONE_WALL_HILLSIDE,
  { fromMeters: 4180, toMeters: 4250, side: 1, endBlendMeters: 10, riseMeters: 3, bankRiseMeters: 0.55 },
] as const

const smoothStep = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

export const getHillsideStrength = (distanceMeters: number, side: number) => {
  const hillside = ESTIMATED_HILLSIDES.find((section) =>
    distanceMeters > section.fromMeters && distanceMeters < section.toMeters && side === section.side,
  )
  if (!hillside) return 0
  return smoothStep(Math.min(
    (distanceMeters - hillside.fromMeters) / hillside.endBlendMeters,
    (hillside.toMeters - distanceMeters) / hillside.endBlendMeters,
  ))
}

// 壁と路肩の形状を残し、奥の斜面だけを公開地表の横断形状へつなぐ。
export const getHillsideGroundWeight = (
  distanceMeters: number, signedLateralDistance: number, roadHalfWidth: number,
) => {
  const edgeDistance = Math.abs(signedLateralDistance) - roadHalfWidth
  return getHillsideStrength(distanceMeters, Math.sign(signedLateralDistance))
    * smoothStep((edgeDistance - 7) / 21) * (1 - smoothStep((edgeDistance - 40) / 35))
}

export const hasHillsideBankAt = (distanceMeters: number, side: number) =>
  ESTIMATED_HILLSIDES.some((section) => section.side === side && section.bankRiseMeters > 0
    && distanceMeters > section.fromMeters && distanceMeters < section.toMeters)

export const getEstimatedHillsideRise = (
  distanceMeters: number,
  signedLateralDistance: number,
  roadHalfWidth: number,
) => {
  const side = Math.sign(signedLateralDistance)
  const hillside = ESTIMATED_HILLSIDES.find((section) =>
    distanceMeters > section.fromMeters && distanceMeters < section.toMeters && side === section.side,
  )
  if (!hillside) return 0

  const along = getHillsideStrength(distanceMeters, side)
  const edgeDistance = Math.abs(signedLateralDistance) - roadHalfWidth
  // 路肩と側溝を保ち、斜面の奥で緩やかに起伏を収束させる。
  const bank = hillside.bankRiseMeters * smoothStep((edgeDistance - 0.65) / 0.75)
  // 3.2kmの石積み背面を路肩外端へつなぐ。高さは壁寸法に基づく推定値。
  const backfillRise = 'backfillRiseMeters' in hillside ? hillside.backfillRiseMeters : 0
  const backfill = backfillRise * smoothStep((edgeDistance - 0.8) / 2.2)
  const slope = (hillside.riseMeters - hillside.bankRiseMeters - backfillRise) * smoothStep((edgeDistance - 3) / 29)
  const fade = 1 - smoothStep((edgeDistance - 48) / 42)
  return (bank + backfill + slope) * along * fade
}

interface HillsideIndex {
  points: readonly RoadPoint[]
  index: RouteSegmentIndexNode
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const hillsideIndices = new WeakMap<readonly RoadPoint[], HillsideIndex[]>()

const getHillsideIndices = (points: readonly RoadPoint[]) => {
  const cached = hillsideIndices.get(points)
  if (cached) return cached
  const indices: HillsideIndex[] = []
  for (const section of ESTIMATED_HILLSIDES) {
    const sectionPoints = points.filter((point) => point.distanceMeters >= section.fromMeters - 1
      && point.distanceMeters <= section.toMeters + 1)
    if (sectionPoints.length < 2) continue
    indices.push({
      points: sectionPoints,
      index: getRouteSegmentIndex(sectionPoints),
      minX: Math.min(...sectionPoints.map((point) => point.x)) - 100,
      maxX: Math.max(...sectionPoints.map((point) => point.x)) + 100,
      minZ: Math.min(...sectionPoints.map((point) => point.z)) - 100,
      maxZ: Math.max(...sectionPoints.map((point) => point.z)) + 100,
    })
  }
  hillsideIndices.set(points, indices)
  return indices
}

// 道路が近接する折返しでも斜面の基準線を切り替えず、他の道路面への隆起を抑える。
export const getHillsideTerrainRise = (
  x: number,
  z: number,
  points: readonly RoadPoint[],
  nearestRoadDistance: number,
  nearestRoadHalfWidth: number,
) => {
  let rise = 0
  for (const section of getHillsideIndices(points)) {
    if (x < section.minX || x > section.maxX || z < section.minZ || z > section.maxZ) continue
    const projection = getNearestRouteProjection(x, z, section.points, section.index)
    const halfWidth = getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2
    const roadProtection = (1 - smoothStep((projection.nearestDistance - nearestRoadDistance) / 24))
      * smoothStep((nearestRoadDistance - nearestRoadHalfWidth) / 0.65)
    rise += getEstimatedHillsideRise(projection.nearestDistanceMeters, projection.signedLateralDistance, halfWidth)
      * roadProtection
  }
  return rise
}
