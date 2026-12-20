import { TUNNEL } from './route'
import { getTunnelCoverHeight, TUNNEL_ARCH_RISE, TUNNEL_ARCH_SPRING_HEIGHT, TUNNEL_INNER_HALF_WIDTH } from './tunnelTerrain'
import { getTerrainRoadCutDistance } from './terrainCut'
import { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'

interface Frame {
  point: { x: number; y: number; z: number }
  normal: { x: number; z: number }
}
interface MeshData { positions: number[]; uvs: number[]; indices: number[] }
const empty = (): MeshData => ({ positions: [], uvs: [], indices: [] })
const smooth = (t: number) => { const v = Math.max(0, Math.min(1, t)); return v * v * (3 - 2 * v) }

// 土被りは坑口から坑口までを覆い、外縁を既存地形へ埋め込む。
export const createTunnelCoverData = (
  frameAt: (station: number) => Frame,
  terrainAt: (x: number, z: number) => number,
  groundAt: (x: number, z: number) => number | null,
) => {
  const roof = empty(), portals = empty()
  const half = TUNNEL_INNER_HALF_WIDTH
  const arc = Array.from({ length: 13 }, (_, i) => {
    const angle = -Math.PI / 2 + Math.PI * i / 12
    return [half * Math.sin(angle), TUNNEL_ARCH_SPRING_HEIGHT + TUNNEL_ARCH_RISE * Math.cos(angle)] as const
  })
  const count = Math.ceil((TUNNEL.toMeters - TUNNEL.fromMeters) / 2)
  const section = (station: number) => {
    const { point, normal } = frameAt(station)
    const edge = getTerrainRoadCutDistance(station) + 1
    const top = (lateral: number) => {
      const x = point.x + normal.x * lateral, z = point.z + normal.z * lateral
      const cover = getTunnelCoverHeight(point.y, lateral, groundAt(x, z))
      const blend = smooth((Math.abs(lateral) - half) / (edge - half))
      return { x, z, y: cover * (1 - blend) + (terrainAt(x, z) - 0.12) * blend }
    }
    const laterals = [-edge, ...arc.map(([x]) => x), edge]
    return { point, normal, edge, top, laterals }
  }
  for (let i = 0; i <= count; i += 1) {
    const station = TUNNEL.fromMeters + (TUNNEL.toMeters - TUNNEL.fromMeters) * i / count
    const { top, laterals } = section(station)
    for (const lateral of laterals) {
      const p = top(lateral)
      roof.positions.push(p.x, p.y, p.z)
      roof.uvs.push(p.x / 24, p.z / 24)
    }
    if (i === count) continue
    const width = laterals.length
    for (let j = 0; j < width - 1; j += 1) {
      const a = i * width + j, b = a + 1, c = a + width, d = c + 1
      roof.indices.push(a, b, c, b, d, c)
    }
  }
  for (const station of [TUNNEL.fromMeters, TUNNEL.toMeters]) {
    const { point, edge, top } = section(station)
    // 同じ横位置に内外の点を置き、アーチの側壁を垂直に閉じる。
    const profile: Array<readonly [number, number]> = [
      [-edge, Math.min(-0.5, top(-edge).y - point.y - 0.5)],
      [-half, -0.5], ...arc, [half, -0.5],
      [edge, Math.min(-0.5, top(edge).y - point.y - 0.5)],
    ]
    const offset = portals.positions.length / 3
    for (const [lateral, bottom] of profile) {
      const p = top(lateral)
      const low = point.y + bottom
      portals.positions.push(p.x, low, p.z, p.x, p.y, p.z)
      portals.uvs.push(lateral / 8, low / 8, lateral / 8, p.y / 8)
    }
    for (let i = 0; i < profile.length - 1; i += 1) {
      const a = offset + i * 2
      // 同一横位置の区間はアーチ側面の境界となる。
      portals.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  return { roof, portals }
}

// 舗装端から覆工までの路肩を内空へ接続する。
export const createTunnelWalkwayData = (frameAt: (station: number) => Frame) => {
  const walkway = empty()
  const count = Math.ceil(TUNNEL.toMeters - TUNNEL.fromMeters)
  for (const side of [-1, 1]) {
    const offset = walkway.positions.length / 3
    for (let i = 0; i <= count; i += 1) {
      const station = TUNNEL.fromMeters + (TUNNEL.toMeters - TUNNEL.fromMeters) * i / count
      const { point, normal } = frameAt(station)
      const edge = getRoadSurfaceWidthAtDistance(station) / 2
      const edgeHeight = point.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(side * edge, station)
      const profile = [[edge - 0.15, point.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(side * (edge - 0.15), station) - 0.005],
        [edge, edgeHeight - 0.005], [edge + 0.03, edgeHeight + 0.14],
        [getTerrainRoadCutDistance(station) + 1, edgeHeight + 0.14]]
      for (const [lateral, height] of profile) {
        const x = point.x + normal.x * lateral * side, z = point.z + normal.z * lateral * side
        walkway.positions.push(x, height, z)
        walkway.uvs.push(station / 8, lateral / 2)
      }
      if (i === count) continue
      for (let j = 0; j < 3; j += 1) {
        const a = offset + i * 4 + j, b = a + 1, c = a + 4, d = c + 1
        if (side > 0) walkway.indices.push(a, b, c, b, d, c)
        else walkway.indices.push(a, c, b, b, c, d)
      }
    }
  }
  return walkway
}
