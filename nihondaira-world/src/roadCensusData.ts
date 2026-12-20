// 国土交通省 令和3年度全国道路・街路交通情勢調査の代表断面値を加工。
// https://www.mlit.go.jp/road/census/r3/data/csv/kasyo22.csv
export const ROAD_CENSUS_SECTIONS = [
  {
    "id": "22701010010",
    "lengthKm": 6.5,
    "carriagewayWidthMeters": 6.0,
    "roadwayWidthMeters": 7.0,
    "stoppingBandUpMeters": 0.0,
    "stoppingBandDownMeters": 0.0,
    "speedLimitKph": 40
  },
  {
    "id": "22701010020",
    "lengthKm": 0.8,
    "carriagewayWidthMeters": 7.0,
    "roadwayWidthMeters": 8.0,
    "stoppingBandUpMeters": 0.0,
    "stoppingBandDownMeters": 0.0,
    "speedLimitKph": 40
  }
] as const
