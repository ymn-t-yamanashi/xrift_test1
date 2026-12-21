import { AERIAL_CANOPY_CANDIDATES, AERIAL_CANOPY_COVERAGE } from './aerialCanopyData'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import { ROAD_CENTERLINE_POINTS } from './route'
import { getVegetationKind, isNearNonForestVegetation } from './vegetationMap'
import { getForestLandUseCoverage } from './landUseTint'
import { OUTER_CANOPY_CANDIDATES, OUTER_CANOPY_COVERAGE } from './outerCanopyData'

export const isAerialCanopyCovered = (station: number) =>
  AERIAL_CANOPY_COVERAGE.some(([from, to]) => station >= from && station < to)

// 画像の揃う側と駅程だけで林内の推定配置を置き換える。
export const isOuterCanopyCovered = (station: number, signedDistance: number) => {
  const distance = Math.abs(signedDistance)
  if (distance < 27 || distance > 57) return false
  const side = Math.sign(signedDistance)
  return OUTER_CANOPY_COVERAGE.some(([s, ranges]) => s === side
    && ranges.some(([from, to]) => station >= from && station < to))
}

const variation = (station: number, offset: number, seed: number) => {
  let n = Math.imul(Math.round(station * 2) + 1, 0x45d9f3b)
    ^ Math.imul(Math.round(offset * 2) + 101, 0x27d4eb2d) ^ Math.imul(seed, 0x165667b1)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// 画像抽出と同じ暫定中心線・前後0.5mの方向で世界座標へ戻す。
export const getAerialCanopyPosition = (station: number, offset: number) => {
  const point = getRoadRenderPointAtDistance(station, ROAD_CENTERLINE_POINTS)
  const a = getRoadRenderPointAtDistance(Math.max(0, station - 0.5), ROAD_CENTERLINE_POINTS)
  const b = getRoadRenderPointAtDistance(Math.min(ROAD_CENTERLINE_POINTS[ROAD_CENTERLINE_POINTS.length - 1].distanceMeters,
    station + 0.5), ROAD_CENTERLINE_POINTS)
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
  return { x: point.x - offset * (b.z - a.z) / length, z: point.z + offset * (b.x - a.x) / length }
}

// 樹冠候補から幹位置を近似する。植生区画と道路等の離隔を優先する。
export const createAerialCanopyTrees = (
  canPlace: (x: number, z: number, scale: number) => boolean,
) => AERIAL_CANOPY_CANDIDATES.flatMap(([station, offset]) => {
  const { x, z } = getAerialCanopyPosition(station, offset)
  const scale = Math.abs(offset) < 14
    ? 1.6 + variation(station, offset, 1) * 0.9
    : 2.1 + variation(station, offset, 1) * 1.2
  if (isNearNonForestVegetation(x, z, scale * 0.6) || !canPlace(x, z, scale)) return []
  const mapped = getVegetationKind(x, z)
  const species: 'conifer' | 'broadleaf' = mapped === 'C' ? 'conifer' : mapped === 'F' ? 'broadleaf'
    : variation(station, offset, 2) > 0.48 ? 'conifer' : 'broadleaf'
  return [{ x, z, scale, species, station, offset,
    foliageHue: variation(station, offset, 3), foliageLightness: variation(station, offset, 4) }]
})

export const createOuterCanopyTrees = (
  canPlace: (x: number, z: number, scale: number) => boolean,
) => OUTER_CANOPY_CANDIDATES.flatMap(([station, offset]) => {
  const { x, z } = getAerialCanopyPosition(station, offset)
  const scale = 2.1 + variation(station, offset, 1) * 1.2
  const mapped = getVegetationKind(x, z)
  if (mapped === null && getForestLandUseCoverage(x, z) < 0.72) return []
  if (isNearNonForestVegetation(x, z, scale * 0.6) || !canPlace(x, z, scale)) return []
  const species: 'conifer' | 'broadleaf' = mapped === 'C' ? 'conifer' : mapped === 'F' ? 'broadleaf'
    : variation(station, offset, 2) > 0.48 ? 'conifer' : 'broadleaf'
  return [{ x, z, scale, species, station, offset,
    foliageHue: variation(station, offset, 3), foliageLightness: variation(station, offset, 4) }]
})
