import { PLATEAU_ROAD_AREAS } from './plateauRoadAreaData'
import { ROAD_CENTERLINE_POINTS, TUNNEL } from './route'

type Point = readonly [number, number]
type Ring = readonly Point[]
interface RoadArea {
  rings: readonly Ring[]
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const CELL_METERS = 64
const cells = new Map<string, RoadArea[]>()

for (const entry of PLATEAU_ROAD_AREAS) {
  const rings: readonly Ring[] = entry.rings
  const xs = rings[0].map(p => p[0]), zs = rings[0].map(p => p[1])
  const area = { rings, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
  for (let x = Math.floor(area.minX / CELL_METERS); x <= Math.floor(area.maxX / CELL_METERS); x += 1) {
    for (let z = Math.floor(area.minZ / CELL_METERS); z <= Math.floor(area.maxZ / CELL_METERS); z += 1) {
      const key = `${x}:${z}`, bucket = cells.get(key)
      if (bucket) bucket.push(area)
      else cells.set(key, [area])
    }
  }
}

const segmentDistanceSquared = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
  return (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2
}

const ringContains = (x: number, z: number, ring: Ring) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [ax, az] = ring[i], [bx, bz] = ring[j]
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
  }
  return inside
}

const ringNear = (x: number, z: number, ring: Ring, distanceSquared: number) => {
  for (let i = 0; i < ring.length; i += 1) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length]
    if (segmentDistanceSquared(x, z, ax, az, bx, bz) <= distanceSquared) return true
  }
  return false
}

// 道路LOD1は平面のため、隧道上の地表には適用しない。
const tunnelPoints = ROAD_CENTERLINE_POINTS.filter(p =>
  p.distanceMeters >= TUNNEL.fromMeters - 40 && p.distanceMeters <= TUNNEL.toMeters + 40)
const nearTunnel = (x: number, z: number) => {
  for (let i = 1; i < tunnelPoints.length; i += 1) {
    const a = tunnelPoints[i - 1], b = tunnelPoints[i]
    if (segmentDistanceSquared(x, z, a.x, a.z, b.x, b.z) <= 25 ** 2) return true
  }
  return false
}

// 外形と穴を考慮して植生の占有範囲を調べる。標高の判定には使わない。
export const isNearMappedRoadArea = (x: number, z: number, margin = 0) => {
  if (![x, z, margin].every(Number.isFinite) || margin < 0) return false
  const distanceSquared = margin ** 2 + 1e-10
  for (let cx = Math.floor((x - margin) / CELL_METERS); cx <= Math.floor((x + margin) / CELL_METERS); cx += 1) {
    for (let cz = Math.floor((z - margin) / CELL_METERS); cz <= Math.floor((z + margin) / CELL_METERS); cz += 1) {
      for (const area of cells.get(`${cx}:${cz}`) ?? []) {
        if (x < area.minX - margin || x > area.maxX + margin || z < area.minZ - margin || z > area.maxZ + margin) continue
        const [outer, ...holes] = area.rings
        const inside = ringContains(x, z, outer) && !holes.some(hole => ringContains(x, z, hole))
        if ((inside || area.rings.some(ring => ringNear(x, z, ring, distanceSquared))) && !nearTunnel(x, z)) return true
      }
    }
  }
  return false
}
