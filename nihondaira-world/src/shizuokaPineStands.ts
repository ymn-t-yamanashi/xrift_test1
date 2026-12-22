import { SHIZUOKA_PINE_STANDS } from './shizuokaPineData'

const CELL = 64
type Ring = readonly (readonly [number, number])[]
interface Stand { rings: readonly Ring[]; minX: number; maxX: number; minZ: number; maxZ: number }
const cells = new Map<string, Stand[]>()

for (const rings of SHIZUOKA_PINE_STANDS) {
  const outer = rings[0]
  const minX = Math.min(...outer.map(p => p[0])), maxX = Math.max(...outer.map(p => p[0]))
  const minZ = Math.min(...outer.map(p => p[1])), maxZ = Math.max(...outer.map(p => p[1]))
  const stand = { rings, minX, maxX, minZ, maxZ }
  for (let x = Math.floor(minX / CELL); x <= Math.floor(maxX / CELL); x++) {
    for (let z = Math.floor(minZ / CELL); z <= Math.floor(maxZ / CELL); z++) {
      const key = `${x}:${z}`, list = cells.get(key) ?? []
      list.push(stand)
      cells.set(key, list)
    }
  }
}

function inside(x: number, z: number, ring: Ring, margin: number) {
  let result = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], dx = b[0] - a[0], dz = b[1] - a[1]
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
    if ((x - a[0] - t * dx) ** 2 + (z - a[1] - t * dz) ** 2 <= margin * margin) return null
    if ((a[1] > z) !== (b[1] > z) && x < dx * (z - a[1]) / dz + a[0]) result = !result
  }
  return result
}

// 簡略化と区画位置の誤差を考慮し、境界から離れた内部だけを使う。
export function isShizuokaPineStand(x: number, z: number, margin = 4) {
  if (![x, z, margin].every(Number.isFinite) || margin < 0) return false
  for (const stand of cells.get(`${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`) ?? []) {
    if (x <= stand.minX + margin || x >= stand.maxX - margin || z <= stand.minZ + margin || z >= stand.maxZ - margin) continue
    if (inside(x, z, stand.rings[0], margin) !== true) continue
    if (stand.rings.slice(1).some(ring => inside(x, z, ring, margin) !== false)) continue
    return true
  }
  return false
}
