import { AERIAL_CANOPY_CANDIDATES, AERIAL_CANOPY_COVERAGE } from './aerialCanopyData'
import { AERIAL_CROWN_RADII_DM, OUTER_CROWN_RADII_DM } from './canopyCrownWidths'
import { AERIAL_CANOPY_COLOR, OUTER_CANOPY_COLOR } from './canopyColorData'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import { ROAD_CENTERLINE_POINTS } from './route'
import { getVegetationKind, isNearNonForestVegetation } from './vegetationMap'
import { getForestLandUseCoverage } from './landUseTint'
import { OUTER_CANOPY_CANDIDATES, OUTER_CANOPY_COVERAGE } from './outerCanopyData'
import { AERIAL_CANOPY_HEIGHTS_DM, OUTER_CANOPY_HEIGHTS_DM,
  AERIAL_CANOPY_CONFIDENCE_PERCENT, OUTER_CANOPY_CONFIDENCE_PERCENT } from './shizuokaCanopyHeights'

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

// 画像の緑の明部の広がりを横幅の参考にする。高さは従来の推定値を維持する。
// 明部の半値半径は樹冠の実測半径ではないため、補正を抑える。
export const getCanopyCrownWidthFactor = (radiusDm: number) =>
  radiusDm > 0 ? Math.max(0.88, Math.min(1.18, Math.sqrt(radiusDm / 16))) : 1

export const getCanopyTreeScale = (
  scale: number, crownWidthFactor: number, xShape = 1, zShape = 1, heightShape = 1,
): [number, number, number] => [
  scale * crownWidthFactor * xShape, scale * heightShape, scale * crownWidthFactor * zShape,
]

// 点群から得た樹冠高は個体の実測樹高ではない。横幅を保ち、高さの補正量を制限する。
export const getCanopyTreeHeightScale = (
  scale: number, species: 'conifer' | 'broadleaf', heightDm: number, confidencePercent = 0,
) => {
  if (!heightDm) return scale
  const modelHeight = species === 'conifer' ? 4.08 : 3.30
  const ratio = heightDm / 10 / (modelHeight * scale)
  const confidence = Math.max(0, Math.min(1, confidencePercent / 100))
  const limited = Math.max(0.8, Math.min(1.8 + 0.7 * confidence, ratio))
  return scale * (1 + (limited - 1) * (0.85 + 0.10 * confidence))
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
  stationRange?: readonly [number, number],
) => AERIAL_CANOPY_CANDIDATES.flatMap(([station, offset], index) => {
  if (stationRange && (station < stationRange[0] || station > stationRange[1])) return []
  const { x, z } = getAerialCanopyPosition(station, offset)
  const scale = Math.abs(offset) < 14
    ? 1.6 + variation(station, offset, 1) * 0.9
    : 2.1 + variation(station, offset, 1) * 1.2
  const crownWidthFactor = getCanopyCrownWidthFactor(AERIAL_CROWN_RADII_DM[index])
  const clearanceScale = scale * Math.max(1, crownWidthFactor)
  if (isNearNonForestVegetation(x, z, clearanceScale * 0.6) || !canPlace(x, z, clearanceScale)) return []
  const mapped = getVegetationKind(x, z)
  const species: 'conifer' | 'broadleaf' = mapped === 'C' ? 'conifer' : mapped === 'F' ? 'broadleaf'
    : variation(station, offset, 2) > 0.48 ? 'conifer' : 'broadleaf'
  return [{ x, z, scale, crownWidthFactor, species, station, offset, heightDm: AERIAL_CANOPY_HEIGHTS_DM[index] ?? 0,
    heightConfidence: AERIAL_CANOPY_CONFIDENCE_PERCENT[index] ?? 0,
    canopyTint: AERIAL_CANOPY_COLOR[index] ?? 0,
    foliageHue: variation(station, offset, 3), foliageLightness: variation(station, offset, 4) }]
})

export const createOuterCanopyTrees = (
  canPlace: (x: number, z: number, scale: number) => boolean,
  stationRange?: readonly [number, number],
) => OUTER_CANOPY_CANDIDATES.flatMap(([station, offset], index) => {
  if (stationRange && (station < stationRange[0] || station > stationRange[1])) return []
  const { x, z } = getAerialCanopyPosition(station, offset)
  const scale = 2.1 + variation(station, offset, 1) * 1.2
  const crownWidthFactor = getCanopyCrownWidthFactor(OUTER_CROWN_RADII_DM[index])
  const clearanceScale = scale * Math.max(1, crownWidthFactor)
  const mapped = getVegetationKind(x, z)
  if (mapped === null && getForestLandUseCoverage(x, z) < 0.72) return []
  if (isNearNonForestVegetation(x, z, clearanceScale * 0.6) || !canPlace(x, z, clearanceScale)) return []
  const species: 'conifer' | 'broadleaf' = mapped === 'C' ? 'conifer' : mapped === 'F' ? 'broadleaf'
    : variation(station, offset, 2) > 0.48 ? 'conifer' : 'broadleaf'
  return [{ x, z, scale, crownWidthFactor, species, station, offset, heightDm: OUTER_CANOPY_HEIGHTS_DM[index] ?? 0,
    heightConfidence: OUTER_CANOPY_CONFIDENCE_PERCENT[index] ?? 0,
    canopyTint: OUTER_CANOPY_COLOR[index] ?? 0,
    foliageHue: variation(station, offset, 3), foliageLightness: variation(station, offset, 4) }]
})
