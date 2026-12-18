export const WORLD_CONFIG = {
  terrainMargin: 120,
  terrainCellSize: 5,
  terrainRoadCutMargin: 2.5,
  forestSpacingMeters: 10,
  shrubSpacingMeters: 40,
  worldUnitsPerMeter: 1,
} as const

/**
 * 2021年道路交通センサスの代表断面幅を、2026年の行政界との照合位置で区分したモデル値。
 * 5,719.113mより先は車道幅員7mを適用。境界後の0.8kmを超える終点側約466mも同幅で暫定延長している。
 */
export const ROAD_WIDTH_PROFILE = [
  { fromDistanceMeters: 0, widthMeters: 6 },
  { fromDistanceMeters: 5719.113, widthMeters: 7 },
] as const

export const getRoadWidthAtDistance = (distanceMeters: number) => {
  let widthMeters: number = ROAD_WIDTH_PROFILE[0].widthMeters
  for (const segment of ROAD_WIDTH_PROFILE) {
    if (distanceMeters < segment.fromDistanceMeters) break
    widthMeters = segment.widthMeters
  }
  return widthMeters
}

export const COLORS = {
  terrain: '#5f7d4f',
  roadLine: '#ece8d7',
  roadCenterLine: '#d9782f',
  roadsideMarker: '#f4f1e8',
  roadsideReflector: '#bd4b3f',
  guardrail: '#aeb4b1',
  guardrailShadow: '#6e7773',
  sea: '#4f86a1',
  distantMountain: '#59707a',
  distantHaze: '#8299a0',
  marker: '#bd4b3f',
  tunnelLining: '#858a89',
  historicToll: '#d9d3c5',
} as const
