import { VEGETATION_LEGEND_NAMES, VEGETATION_POLYGONS, type VegetationKind, type VegetationPolygon } from './vegetationData'
import { isShizuokaPineStand } from './shizuokaPineStands'

type Ring = VegetationPolygon[3][number]
interface Area {
  polygon: VegetationPolygon
  legend: string
  minX: number; maxX: number; minZ: number; maxZ: number
}

const CELL = 64
const cells = new Map<string, Area[]>()
export const VEGETATION_AREAS: Area[] = []
for (const [index, polygon] of VEGETATION_POLYGONS.entries()) {
  const outer = polygon[3][0]
  const area = { polygon, legend: VEGETATION_LEGEND_NAMES[index], minX: Math.min(...outer.map(p => p[0])), maxX: Math.max(...outer.map(p => p[0])),
    minZ: Math.min(...outer.map(p => p[1])), maxZ: Math.max(...outer.map(p => p[1])) }
  VEGETATION_AREAS.push(area)
  for (let i = Math.floor(Math.max(-140, area.minX) / CELL); i <= Math.floor(Math.min(2640, area.maxX) / CELL); i++) {
    for (let j = Math.floor(Math.max(-220, area.minZ) / CELL); j <= Math.floor(Math.min(2060, area.maxZ) / CELL); j++) {
      const key = `${i}:${j}`, entries = cells.get(key) ?? []
      entries.push(area); cells.set(key, entries)
    }
  }
}

const inRing = (x: number, z: number, ring: Ring) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}

const nearRing = (x: number, z: number, ring: Ring, margin: number) => {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], dx = b[0] - a[0], dz = b[1] - a[1]
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
    if ((x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2 < margin * margin) return true
  }
  return false
}

export const isInsideVegetationArea = (x: number, z: number, area: Area, margin = 0) => {
  if (x < area.minX || x > area.maxX || z < area.minZ || z > area.maxZ) return false
  const rings = area.polygon[3]
  if (!inRing(x, z, rings[0]) || rings.slice(1).some(r => inRing(x, z, r))) return false
  return margin <= 0 || !rings.some(r => nearRing(x, z, r, margin))
}

// 境界付近は地図の位置誤差を考慮し、分類を確定しない。
const getVegetationArea = (x: number, z: number, margin: number): Area | null => {
  const areas = cells.get(`${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`) ?? []
  for (const area of areas) {
    if (isInsideVegetationArea(x, z, area, margin)) return area
  }
  return null
}

export const getVegetationKind = (x: number, z: number, margin = 3): VegetationKind | null =>
  getVegetationArea(x, z, margin)?.polygon[0] ?? null

export type ForestCommunity = 'pine' | 'plantation' | 'evergreen' | 'deciduous'
export const getForestCommunityForLegend = (legend: string): ForestCommunity | null => {
  if (legend === 'アカマツ群落（VII）') return 'pine'
  if (legend === 'スギ・ヒノキ・サワラ植林') return 'plantation'
  if (legend === 'コナラ群落（VII）') return 'deciduous'
  if (legend === 'シイ・カシ二次林' || legend === 'ミミズバイ－スダジイ群集'
    || legend === 'イノデ－タブノキ群集') return 'evergreen'
  return null
}
export const getForestCommunity = (x: number, z: number, margin = 3): ForestCommunity | null => {
  const area = getVegetationArea(x, z, margin)
  if (area?.polygon[0] === 'C' && isShizuokaPineStand(x, z, Math.max(4, margin))) return 'pine'
  return area ? getForestCommunityForLegend(area.legend) : null
}

export const isMappedForest = (kind: VegetationKind | null) => kind === 'F' || kind === 'C'

// 非森林の区画内とその周辺には汎用樹木を置かない。穴は区画外として扱う。
export const isNearNonForestVegetation = (x: number, z: number, margin = 0) => {
  if (![x, z, margin].every(Number.isFinite) || margin < 0) return false
  for (let i = Math.floor((x - margin) / CELL); i <= Math.floor((x + margin) / CELL); i++) {
    for (let j = Math.floor((z - margin) / CELL); j <= Math.floor((z + margin) / CELL); j++) {
      for (const area of cells.get(`${i}:${j}`) ?? []) {
        if (isMappedForest(area.polygon[0]) || x < area.minX - margin || x > area.maxX + margin
          || z < area.minZ - margin || z > area.maxZ + margin) continue
        if (isInsideVegetationArea(x, z, area)
          || (margin > 0 && area.polygon[3].some(ring => nearRing(x, z, ring, margin)))) return true
      }
    }
  }
  return false
}
