import { getForestCommunityForLegend, VEGETATION_AREAS, type ForestCommunity } from './vegetationMap'
import type { VegetationKind } from './vegetationData'
import { isShizuokaPineStand } from './shizuokaPineStands'

// 線形色空間の乗算係数。植生図は地表の材質や色の測量値を示さないため、
// 林床、畑、市街地の色調を控えめに推定する。X は従来の色を維持する。
const TINTS: Record<VegetationKind, readonly [number, number, number]> = {
  T: [1.19, 0.82, 0.76], B: [0.88, 0.89, 0.70], O: [1.07, 0.94, 0.82],
  C: [0.72, 0.77, 0.70], F: [0.79, 0.81, 0.69], U: [1.15, 0.91, 1.65],
  S: [0.91, 0.95, 0.76], X: [1, 1, 1],
}
const KINDS: readonly VegetationKind[] = ['X', 'T', 'B', 'O', 'C', 'F', 'U', 'S']
export const GROUND_TINT_GRID = { minX: -140, minZ: -220, maxX: 2640, maxZ: 2060, step: 4 } as const
const { minX, minZ, maxX, maxZ, step } = GROUND_TINT_GRID
const width = (maxX - minX) / step + 1, height = (maxZ - minZ) / step + 1
const grid = new Uint8Array(width * height)
const communities: readonly (ForestCommunity | null)[] = [null, 'pine', 'plantation', 'evergreen', 'deciduous']
const communityGrid = new Uint8Array(width * height)

// 走査線で穴を含む区画を格子に写す。重なりは植生検索と同じ順序を優先する。
for (const area of [...VEGETATION_AREAS].reverse()) {
  const code = KINDS.indexOf(area.polygon[0])
  const community = communities.indexOf(getForestCommunityForLegend(area.legend))
  const first = Math.max(0, Math.ceil((area.minZ - minZ) / step))
  const last = Math.min(height - 1, Math.floor((area.maxZ - minZ) / step))
  for (let row = first; row <= last; row++) {
    const z = minZ + row * step, crossings: number[] = []
    for (const ring of area.polygon[3]) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[j], b = ring[i]
        if ((a[1] > z) !== (b[1] > z)) crossings.push(a[0] + (z - a[1]) * (b[0] - a[0]) / (b[1] - a[1]))
      }
    }
    crossings.sort((a, b) => a - b)
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const left = Math.max(0, Math.ceil((crossings[i] - minX) / step))
      const right = Math.min(width, Math.ceil((crossings[i + 1] - minX) / step))
      if (left < right) {
        grid.fill(code, row * width + left, row * width + right)
        communityGrid.fill(community, row * width + left, row * width + right)
      }
    }
  }
}

// 森林簿の単一アカマツ区画は植生図の針葉樹区画の内部だけで使う。
for (let i = 0; i < grid.length; i++) {
  if (KINDS[grid[i]] === 'C'
    && isShizuokaPineStand(minX + (i % width) * step, minZ + Math.floor(i / width) * step, 4)) {
    communityGrid[i] = communities.indexOf('pine')
  }
}

// 林冠の色と起伏の強さを景観用に推定する。色は線形色空間の倍率。
export const CANOPY_COMMUNITY_APPEARANCE: readonly (readonly [number, number, number, number])[] = [
  [1, 1, 1, 1], [1.08, 1.02, 0.94, 1.10], [0.86, 0.94, 1.04, 0.75],
  [0.94, 0.98, 0.97, 0.90], [1.10, 1.05, 0.90, 1.20],
]

export const getVegetationCanopyAppearance = (x: number, z: number): readonly [number, number, number, number] => {
  if (x <= minX || x >= maxX || z <= minZ || z >= maxZ) return CANOPY_COMMUNITY_APPEARANCE[0]
  const gx = (x - minX) / step, gz = (z - minZ) / step
  const col = Math.floor(gx), row = Math.floor(gz), u = gx - col, v = gz - row, i = row * width + col
  const a = CANOPY_COMMUNITY_APPEARANCE[communityGrid[i]], b = CANOPY_COMMUNITY_APPEARANCE[communityGrid[i + 1]]
  const c = CANOPY_COMMUNITY_APPEARANCE[communityGrid[i + width]], d = CANOPY_COMMUNITY_APPEARANCE[communityGrid[i + width + 1]]
  const edge = Math.min(1, Math.min(x - minX, maxX - x, z - minZ, maxZ - z) / 8)
  const fade = edge * edge * (3 - 2 * edge)
  const channel = (k: number) => 1 + (((a[k] * (1 - u) + b[k] * u) * (1 - v)
    + (c[k] * (1 - u) + d[k] * u) * v) - 1) * fade
  return [channel(0), channel(1), channel(2), channel(3)]
}

// 植生図の森林区分を優先し、未分類部では土地利用の森林率を使う。
export const getVegetationForestCoverage = (x: number, z: number, fallback: number) => {
  if (x <= minX || x >= maxX || z <= minZ || z >= maxZ) return fallback
  const gx = (x - minX) / step, gz = (z - minZ) / step
  const col = Math.floor(gx), row = Math.floor(gz), u = gx - col, v = gz - row
  const offset = row * width + col
  const at = (i: number) => {
    const kind = KINDS[grid[i]]
    return kind === 'X' ? fallback : kind === 'F' || kind === 'C' ? 1 : 0
  }
  const mapped = (at(offset) * (1 - u) + at(offset + 1) * u) * (1 - v)
    + (at(offset + width) * (1 - u) + at(offset + width + 1) * u) * v
  const edge = Math.min(1, Math.min(x - minX, maxX - x, z - minZ, maxZ - z) / 8)
  const fade = edge * edge * (3 - 2 * edge)
  return fallback + (mapped - fallback) * fade
}

// 格子間を補間して境界をなじませ、抽出範囲の端では従来の色へ戻す。
export const getVegetationGroundTint = (x: number, z: number): [number, number, number] => {
  if (x <= minX || x >= maxX || z <= minZ || z >= maxZ) return [1, 1, 1]
  const gx = (x - minX) / step, gz = (z - minZ) / step
  const col = Math.floor(gx), row = Math.floor(gz), u = gx - col, v = gz - row
  const offset = row * width + col
  const a = TINTS[KINDS[grid[offset]]], b = TINTS[KINDS[grid[offset + 1]]]
  const c = TINTS[KINDS[grid[offset + width]]], d = TINTS[KINDS[grid[offset + width + 1]]]
  const edge = Math.min(1, Math.min(x - minX, maxX - x, z - minZ, maxZ - z) / 8)
  const fade = edge * edge * (3 - 2 * edge)
  const channel = (i: number) => 1 + (((a[i] * (1 - u) + b[i] * u) * (1 - v)
    + (c[i] * (1 - u) + d[i] * u) * v) - 1) * fade
  return [channel(0), channel(1), channel(2)]
}
