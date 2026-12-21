import { ROAD_CENSUS_SECTIONS } from './roadCensusData'
import { getObservedRoadWidth } from './observedRoadWidths'

export const WORLD_CONFIG = {
  terrainMargin: 120,
  terrainCellSize: 5,
  terrainRoadCutMargin: 3,
  terrainRoadCutOverlap: 0.5,
  forestSpacingMeters: 8,
  shrubSpacingMeters: 40,
  worldUnitsPerMeter: 1,
} as const

/**
 * 2021年道路交通センサスの代表断面幅を、2026年の行政界との照合位置で区分したモデル値。
 * 5,719.113mを代表断面の区分境界とする。実際の幅員移行位置は未測量。
 * 境界前後は推定移行区間で滑らかにつなぎ、終点側約466mも同幅で暫定延長する。
 */
export const ROAD_WIDTH_PROFILE = [
  { fromDistanceMeters: 0, widthMeters: ROAD_CENSUS_SECTIONS[0].carriagewayWidthMeters },
  { fromDistanceMeters: 5719.113, widthMeters: ROAD_CENSUS_SECTIONS[1].carriagewayWidthMeters },
] as const

export const ROAD_WIDTH_TRANSITION_HALF_LENGTH_METERS = 20

// 道路交通センサスの車道部幅員と車道幅員の差は代表断面で合計1m。
// 左右各0.5mへの均等配分は地図上の実測ではなく、暫定的な路肩モデル。
export const ROAD_SHOULDER_WIDTH_PER_SIDE_METERS = 0.5
export const ORANGE_CENTER_LINE_WIDTH_METERS = 0.14
export const ROAD_SURFACE_Y_OFFSET_METERS = 0.02

export const getCensusRoadWidthAtDistance = (distanceMeters: number) => {
  let widthMeters: number = ROAD_WIDTH_PROFILE[0].widthMeters
  for (const segment of ROAD_WIDTH_PROFILE.slice(1)) {
    const start = segment.fromDistanceMeters - ROAD_WIDTH_TRANSITION_HALF_LENGTH_METERS
    const end = segment.fromDistanceMeters + ROAD_WIDTH_TRANSITION_HALF_LENGTH_METERS
    if (distanceMeters <= start) break
    if (distanceMeters < end) {
      const t = (distanceMeters - start) / (end - start)
      const blend = t * t * (3 - 2 * t)
      return widthMeters + (segment.widthMeters - widthMeters) * blend
    }
    widthMeters = segment.widthMeters
  }
  return widthMeters
}

// 航空画像で両側の白線を照合できた区間だけ、代表幅を補正する。
export const getRoadWidthAtDistance = (distanceMeters: number) =>
  getObservedRoadWidth(distanceMeters, getCensusRoadWidthAtDistance(distanceMeters))

export const getRoadSurfaceWidthAtDistance = (distanceMeters: number) =>
  getRoadWidthAtDistance(distanceMeters) + ROAD_SHOULDER_WIDTH_PER_SIDE_METERS * 2

export const COLORS = {
  terrain: '#5f7d4f',
  roadLine: '#ece8d7',
  roadCenterLine: '#d9782f',
  roadsideMarker: '#f4f1e8',
  roadsideReflector: '#bd4b3f',
  guardrail: '#c5cac7',
  guardrailShadow: '#78817d',
  sea: '#4f86a1',
  distantMountain: '#59707a',
  distantHaze: '#8299a0',
  marker: '#bd4b3f',
  tunnelLining: '#858a89',
  historicToll: '#d9d3c5',
} as const
