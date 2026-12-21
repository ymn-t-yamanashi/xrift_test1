import { SHIZUOKA_CROSS_SECTIONS } from './shizuokaCrossSections'
import { ESTIMATED_HILLSIDES, STONE_WALL_HILLSIDE } from './terrainHillside'

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

const offsets = [6, 8, 12, 18, 28, 40] as const
const columns = [[4, -1, 3, 2, 1, 0], [5, -1, 6, 7, 8, 9]] as const

// 各側の8m地点を基準にした静岡県LP地表高差を補間する。
export const getShizuokaCrossSectionDelta = (station: number, lateral: number): number | null => {
  const row = station / 5, lo = Math.floor(row), distance = Math.abs(lateral)
  if (lo < 0 || lo + 1 >= SHIZUOKA_CROSS_SECTIONS.length || distance < 6 || distance > 40) return null
  const side = lateral < 0 ? 0 : 1, cols = columns[side]
  let i = 1
  while (i < offsets.length - 1 && distance > offsets[i]) i++
  const u = (distance - offsets[i - 1]) / (offsets[i] - offsets[i - 1])
  const at = (r: number, c: number): number | null => cols[c] === -1 ? 0 : SHIZUOKA_CROSS_SECTIONS[r][cols[c]]
  const a = at(lo, i - 1), b = at(lo, i), c = at(lo + 1, i - 1), d = at(lo + 1, i)
  if (a === null || b === null || c === null || d === null) return null
  const t = row - lo
  return ((a + (b - a) * u) * (1 - t) + (c + (d - c) * u) * t) / 100
}

// 擁壁・隧道・山頂の専用地形を保護し、道路端と外縁で滑らかに接続する。
export const getShizuokaCrossSectionWeight = (station: number, distance: number, halfWidth: number) => {
  if (station < 0 || station >= 6620 || distance < 6 || distance > 40) return 0
  // 石積み斜面の先で補正を再開し、山頂の折返し手前で収束させる。
  let along = station < STONE_WALL_HILLSIDE.toMeters
    ? 1 - smooth((station - 5900) / 100) : 1 - smooth((station - 6500) / 120)
  if (station > 5550 && station < 5900) {
    along *= 1 - smooth((station - 5550) / 100) * (1 - smooth((station - 5800) / 100))
  }
  for (const section of ESTIMATED_HILLSIDES) {
    const gap = Math.max(section.fromMeters - station, station - section.toMeters, 0)
    along *= smooth(gap / 45)
  }
  return along * smooth((distance - halfWidth - 3) / 3) * (1 - smooth((distance - 22) / 18))
}
