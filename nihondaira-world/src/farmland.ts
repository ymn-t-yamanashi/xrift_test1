import { FARMLAND_POLYGONS } from './farmlandData'

// 農地の境界付近で追加の林内樹木を減らす。既存の航空画像由来の樹冠は変更しない。
const CELL = 50
const FADE = 4
type Ring = readonly (readonly [number, number])[]
type Parcel = { rings: readonly Ring[] }
const cells = new Map<string, Parcel[]>()
const key = (x: number, z: number) => `${x}:${z}`

for (const [, rings] of FARMLAND_POLYGONS) {
  const outer = rings[0]
  const xs = outer.map(([x]) => x / 2), zs = outer.map(([, z]) => z / 2)
  const parcel = { rings }
  for (let x = Math.floor((Math.min(...xs) - FADE) / CELL); x <= Math.floor((Math.max(...xs) + FADE) / CELL); x++) {
    for (let z = Math.floor((Math.min(...zs) - FADE) / CELL); z <= Math.floor((Math.max(...zs) + FADE) / CELL); z++) {
      const k = key(x, z), list = cells.get(k) ?? []
      list.push(parcel)
      cells.set(k, list)
    }
  }
}

// 内外判定と境界までの距離を同じ辺の走査で求める。
const measureRing = (ring: Ring, x: number, z: number) => {
  let inside = false, distanceSquared = Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0] / 2, az = ring[j][1] / 2
    const bx = ring[i][0] / 2, bz = ring[i][1] / 2
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
    const dx = bx - ax, dz = bz - az, length = dx * dx + dz * dz
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length)) : 0
    distanceSquared = Math.min(distanceSquared, (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2)
  }
  return { inside, distanceSquared }
}

export const getFarmlandInfluence = (x: number, z: number): number => {
  const parcels = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))
  if (!parcels) return 0
  let nearest = Infinity
  for (const { rings } of parcels) {
    const outer = measureRing(rings[0], x, z)
    let inside = outer.inside, distance = outer.distanceSquared
    for (let i = 1; i < rings.length; i++) {
      const hole = measureRing(rings[i], x, z)
      if (hole.inside) inside = false
      distance = Math.min(distance, hole.distanceSquared)
    }
    if (inside) return 1
    nearest = Math.min(nearest, distance)
  }
  const t = Math.min(1, Math.sqrt(nearest) / FADE)
  return 1 - t * t * (3 - 2 * t)
}
