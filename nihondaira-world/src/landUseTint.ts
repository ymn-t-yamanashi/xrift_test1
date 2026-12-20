import { LAND_USE_COL_START, LAND_USE_ROWS, LAND_USE_ROW_START } from './landUseData'

// 100m土地利用区分を地表色と追加樹木の密度に使う。標高や個々の植生は推定しない。
const ORIGIN_LAT = 34.9812895
const ORIGIN_LON = 138.4385976
const LONGITUDE_SCALE = 111320 * Math.cos(ORIGIN_LAT * Math.PI / 180)
const TINTS: Record<string, readonly [number, number, number]> = {
  F: [0.91, 1.04, 0.95], // 森林
  A: [1.06, 1.02, 0.89], // その他の農用地
  P: [0.97, 1.02, 0.94], // 田
  B: [1.04, 0.97, 0.95], // 建物用地
  R: [1.02, 0.98, 0.96], // 道路
  T: [1.02, 0.98, 0.96], // 鉄道
  W: [1.05, 0.99, 0.92], // 荒地
  O: [1.02, 1.00, 0.95], // その他の用地
  H: [0.96, 1.00, 1.03], // 水域
  S: [1.03, 1.00, 0.94], // 海浜
  G: [1.00, 1.04, 0.91], // ゴルフ場
}
const NEUTRAL = [1, 1, 1] as const
const smooth = (t: number) => t * t * (3 - 2 * t)

const getCellTint = (row: number, col: number) => {
  const code = LAND_USE_ROWS[row - LAND_USE_ROW_START]?.[col - LAND_USE_COL_START]
  return TINTS[code ?? ''] ?? NEUTRAL
}

// 各メッシュの中心間を補間し、区画境界に硬い色の線が出ないようにする。
export const getLandUseTint = (x: number, z: number): [number, number, number] => {
  const row = (ORIGIN_LAT - z / 111320) * 1200 - 0.5
  const col = (ORIGIN_LON + x / LONGITUDE_SCALE - 100) * 800 - 0.5
  const r = Math.floor(row), c = Math.floor(col)
  const u = smooth(col - c), v = smooth(row - r)
  const a = getCellTint(r, c), b = getCellTint(r, c + 1)
  const d = getCellTint(r + 1, c), e = getCellTint(r + 1, c + 1)
  const blend = (channel: number) =>
    (a[channel] * (1 - u) + b[channel] * u) * (1 - v)
    + (d[channel] * (1 - u) + e[channel] * u) * v
  return [blend(0), blend(1), blend(2)]
}

// 追加の林内樹木を置く際の目安。農地などの中心には低い重みを与える。
// 区分外では従来の配置を維持し、100m区画の境界付近は滑らかにつなぐ。
export const getWoodlandLandUseWeight = (x: number, z: number): number => {
  const row = (ORIGIN_LAT - z / 111320) * 1200 - 0.5
  const col = (ORIGIN_LON + x / LONGITUDE_SCALE - 100) * 800 - 0.5
  const r = Math.floor(row), c = Math.floor(col)
  const u = smooth(col - c), v = smooth(row - r)
  const weight = (cellRow: number, cellCol: number) => {
    const code = LAND_USE_ROWS[cellRow - LAND_USE_ROW_START]?.[cellCol - LAND_USE_COL_START]
    if (code === 'A' || code === 'P' || code === 'B' || code === 'G' || code === 'H') return 0.1
    if (code === 'W' || code === 'O' || code === 'S' || code === 'R' || code === 'T') return 0.5
    return 1
  }
  return (weight(r, c) * (1 - u) + weight(r, c + 1) * u) * (1 - v)
    + (weight(r + 1, c) * (1 - u) + weight(r + 1, c + 1) * u) * v
}

// 森林区分の中心間を補間する。対象外の区画は森林として扱わない。
export const getForestLandUseCoverage = (x: number, z: number): number => {
  const row = (ORIGIN_LAT - z / 111320) * 1200 - 0.5
  const col = (ORIGIN_LON + x / LONGITUDE_SCALE - 100) * 800 - 0.5
  const r = Math.floor(row), c = Math.floor(col)
  const u = smooth(col - c), v = smooth(row - r)
  const forest = (rr: number, cc: number) => LAND_USE_ROWS[rr - LAND_USE_ROW_START]?.[cc - LAND_USE_COL_START] === 'F' ? 1 : 0
  return (forest(r, c) * (1 - u) + forest(r, c + 1) * u) * (1 - v)
    + (forest(r + 1, c) * (1 - u) + forest(r + 1, c + 1) * u) * v
}
