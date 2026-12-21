import { getRoadRenderPointAtDistance } from './roadGeometry'
import { getWoodlandLandUseWeight } from './landUseTint'
import { getFarmlandInfluence } from './farmland'
import { getVegetationKind, isMappedForest, isNearNonForestVegetation } from './vegetationMap'
import type { RoadPoint } from './route'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { isOuterCanopyCovered } from './aerialCanopy'

// 樹林が見える区間の奥行きを推定する。範囲と密度は測量値ではない。
export const WOODLAND_SECTIONS = [
  { from: 2150, to: 4650 },
  { from: 5980, to: 6360 },
] as const
export const WOODLAND_MIN_SPACING = 7

const sample = (station: number, side: number, row: number, salt: number) => {
  let value = Math.imul(station + 1, 0x45d9f3b) ^ Math.imul(side + 2, 0x27d4eb2d)
    ^ Math.imul(row + 1, 0x165667b1) ^ Math.imul(salt + 1, 0x9e3779b9)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

export interface WoodlandTree {
  x: number
  z: number
  scale: number
  species: 'conifer' | 'broadleaf'
  foliageHue: number
  foliageLightness: number
}

export const createWoodlandTrees = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  existing: readonly { x: number; z: number }[],
  canPlace: (x: number, z: number, scale: number) => boolean,
) => {
  const occupied = new Map<string, { x: number; z: number }[]>()
  const cell = WOODLAND_MIN_SPACING
  const key = (x: number, z: number) => `${x}:${z}`
  const insert = (x: number, z: number) => {
    const k = key(Math.floor(x / cell), Math.floor(z / cell))
    const entries = occupied.get(k) ?? []
    entries.push({ x, z })
    occupied.set(k, entries)
  }
  const clear = (x: number, z: number) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell)
    for (let i = cx - 1; i <= cx + 1; i += 1) for (let j = cz - 1; j <= cz + 1; j += 1) {
      for (const other of occupied.get(key(i, j)) ?? []) {
        if (Math.hypot(x - other.x, z - other.z) < cell) return false
      }
    }
    return true
  }
  existing.forEach(({ x, z }) => insert(x, z))
  const trees: WoodlandTree[] = []
  for (const section of WOODLAND_SECTIONS) {
    for (let station = section.from; station <= section.to; station += 9) {
      for (const side of [-1, 1]) for (let row = 0; row < 3; row += 1) {
        const along = station + (sample(station, side, row, 0) - 0.5) * 7
        const frame = getRoadRenderPointAtDistance(along, points)
        const offset = 33 + row * 13 + (sample(station, side, row, 1) - 0.5) * 9
        const x = frame.x + Math.cos(frame.heading) * offset * side
        const z = frame.z - Math.sin(frame.heading) * offset * side
        const edge = Math.min(along - section.from, section.to - along)
        const fade = Math.max(0, Math.min(1, edge / 100))
        const patch = (Math.sin(x / 39 + 0.6) * Math.cos(z / 47) + 1) / 2
        if (sample(station, side, row, 2) > fade * (0.66 + 0.32 * patch)) continue
        // 林内の追加配置だけに土地利用を使い、道路際の既存の樹木は維持する。
        if (sample(station, side, row, 12) < getFarmlandInfluence(x, z)) continue
        const mapped = getVegetationKind(x, z)
        if (mapped !== null && !isMappedForest(mapped)) continue
        if (mapped === null && sample(station, side, row, 7) > getWoodlandLandUseWeight(x, z)) continue
        const projection = getNearestRouteProjection(x, z, points, index)
        if (isOuterCanopyCovered(projection.nearestDistanceMeters, projection.signedLateralDistance)) continue
        if (projection.nearestDistance < 27 || projection.nearestDistance > 65
          || Math.abs(projection.nearestDistanceMeters - along) > 120) continue
        const scale = 2.1 + sample(station, side, row, 3) * 1.15
        if (isNearNonForestVegetation(x, z, scale * 0.6)) continue
        if (!clear(x, z) || !canPlace(x, z, scale)) continue
        trees.push({
          x, z, scale,
          species: mapped === 'C' ? 'conifer' : mapped === 'F' ? 'broadleaf'
            : sample(station, side, row, 4) < 0.35 + patch * 0.3 ? 'conifer' : 'broadleaf',
          foliageHue: sample(station, side, row, 5),
          foliageLightness: sample(station, side, row, 6),
        })
        insert(x, z)
      }
    }
  }
  return trees
}
