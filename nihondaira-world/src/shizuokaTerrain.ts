import { SHIZUOKA_TERRAIN_HEIGHTS, SHIZUOKA_TERRAIN_GRID } from './shizuokaTerrainData'
import { ROADSIDE_GRID, ROADSIDE_HEIGHTS, ROADSIDE_HEIGHT_TILE_INDEX } from './shizuokaRoadsideGrid'
import { getTerrainReferenceHeight } from './terrainReferenceHeight'
import { ESTIMATED_HILLSIDES } from './terrainHillside'
import { TUNNEL } from './route'
import { createRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentPoint } from './routeSpatialIndex'

const grid = SHIZUOKA_TERRAIN_GRID
const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

// 静岡県の地表格子を双線形補間する。欠損をまたぐ補間は行わない。
export const getShizuokaGroundHeight = (x: number, z: number): number | null => {
  const gx = (x - grid.minX) / grid.step, gz = (z - grid.minZ) / grid.step
  const ix = Math.floor(gx), iz = Math.floor(gz)
  if (ix < 0 || iz < 0 || ix + 1 >= grid.width || iz + 1 >= grid.height) return null
  const read = (column: number, row: number) => SHIZUOKA_TERRAIN_HEIGHTS[row * grid.width + column]
  const a = read(ix, iz), b = read(ix + 1, iz), c = read(ix, iz + 1), d = read(ix + 1, iz + 1)
  if ([a, b, c, d].includes(-32768)) return null
  const u = gx - ix, v = gz - iz
  return ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v) / 10
}

const readRoadsideHeight = (column: number, row: number): number | null => {
  const cells = ROADSIDE_GRID.cells
  const tx = Math.floor(column / cells), tz = Math.floor(row / cells)
  const tile = ROADSIDE_HEIGHT_TILE_INDEX[`${tx}:${tz}`]
  if (tile === undefined) return null
  const value = ROADSIDE_HEIGHTS[tile * cells * cells + (row - tz * cells) * cells + column - tx * cells]
  return value === -32768 ? null : value / 10
}

// 道路沿いの2m格子を補間する。欠損や範囲外では従来の10m格子へ戻す。
export const getShizuokaRoadsideGroundHeight = (x: number, z: number): number | null => {
  const gx = x / ROADSIDE_GRID.step, gz = z / ROADSIDE_GRID.step
  const column = Math.floor(gx), row = Math.floor(gz), u = gx - column, v = gz - row
  const a = readRoadsideHeight(column, row), b = readRoadsideHeight(column + 1, row)
  const c = readRoadsideHeight(column, row + 1), d = readRoadsideHeight(column + 1, row + 1)
  if (a === null || b === null || c === null || d === null) return null
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
}

const groundRoutes = new WeakMap<readonly RouteSegmentPoint[], readonly RouteSegmentPoint[]>()
const roadsideGroundRoutes = new WeakMap<readonly RouteSegmentPoint[], readonly RouteSegmentPoint[]>()
const getGroundRoute = (points: readonly RouteSegmentPoint[], roadside = false) => {
  const cache = roadside ? roadsideGroundRoutes : groundRoutes
  const cached = cache.get(points)
  if (cached) return cached
  const sampled: RouteSegmentPoint[] = []
  for (const p of points) {
    if (sampled.length && p.distanceMeters - sampled[sampled.length - 1].distanceMeters < 5 && p !== points[points.length - 1]) continue
    const height = (roadside ? getShizuokaRoadsideGroundHeight(p.x, p.z) : null) ?? getShizuokaGroundHeight(p.x, p.z)
    if (height === null) throw new Error('道路中心線の静岡県標高が欠損しています')
    sampled.push({ x: p.x, z: p.z, y: height, distanceMeters: p.distanceMeters })
  }
  cache.set(points, sampled)
  return sampled
}

interface ProtectedTerrain {
  points: readonly RouteSegmentPoint[]
  index: ReturnType<typeof createRouteSegmentIndex>
  minX: number; maxX: number; minZ: number; maxZ: number
}
const protectedTerrain = new WeakMap<readonly RouteSegmentPoint[], ProtectedTerrain[]>()
const getProtectedTerrain = (points: readonly RouteSegmentPoint[]) => {
  const cached = protectedTerrain.get(points)
  if (cached) return cached
  const sections = [...ESTIMATED_HILLSIDES, TUNNEL]
  const areas = sections.flatMap((section): ProtectedTerrain[] => {
    const path = points.filter((p) => p.distanceMeters >= section.fromMeters - 15
      && p.distanceMeters <= section.toMeters + 15)
    if (path.length < 2) return []
    return [{
      points: path, index: createRouteSegmentIndex(path),
      minX: Math.min(...path.map((p) => p.x)) - 95, maxX: Math.max(...path.map((p) => p.x)) + 95,
      minZ: Math.min(...path.map((p) => p.z)) - 95, maxZ: Math.max(...path.map((p) => p.z)) + 95,
    }]
  })
  protectedTerrain.set(points, areas)
  return areas
}

// 擁壁・斜面・隧道の近くでは既存形状を維持する。距離で滑らかに減衰させる。
const getRoadsideCorrectionWeight = (x: number, z: number, points: readonly RouteSegmentPoint[]) => {
  let weight = 1
  for (const area of getProtectedTerrain(points)) {
    if (x < area.minX || x > area.maxX || z < area.minZ || z > area.maxZ) continue
    const distance = getNearestRouteProjection(x, z, area.points, area.index).nearestDistance
    weight = Math.min(weight, smooth((distance - 55) / 40))
    if (weight === 0) break
  }
  return weight
}

// 公開地表の横断勾配を路肩の外側へ早めに反映する。道路面と側溝は保護する。
// 位置ずれや切土の差による急な変化を抑え、55mで従来の補正へ戻す。
export const getShizuokaRoadsideCorrection = (
  x: number, z: number, points: readonly RouteSegmentPoint[], edgeDistance: number,
  rawRelief: number, baseRelief: number,
) => {
  if (edgeDistance <= 3 || edgeDistance >= 55) return 0
  const weight = getRoadsideCorrectionWeight(x, z, points)
  if (weight === 0) return 0
  const cap = 0.35 * (edgeDistance - 3)
  const difference = rawRelief * smooth((edgeDistance - 3) / 17) - baseRelief
  return cap * Math.tanh(difference / cap) * (1 - smooth((edgeDistance - 30) / 25)) * weight
}

// 近接道路間では基準高を補間し、折返しでの段差を抑える。
export const getShizuokaReliefInputs = (
  x: number, z: number, points: readonly RouteSegmentPoint[],
  distanceMeters: number, distanceToRoad: number, roadHalfWidth: number,
) => {
  const edgeDistance = distanceToRoad - roadHalfWidth
  const strength = smooth((edgeDistance - 12) / 43)
  const ground = getShizuokaGroundHeight(x, z)
  if (ground === null) return { rawRelief: 0, baseRelief: 0 }
  const getRawRelief = (height: number, roadside: boolean) => {
    const route = getGroundRoute(points, roadside)
    let lo = 0, hi = route.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (route[mid].distanceMeters <= distanceMeters) lo = mid
      else hi = mid
    }
    const a = route[lo], b = route[hi]
    const t = Math.max(0, Math.min(1, (distanceMeters - a.distanceMeters) / (b.distanceMeters - a.distanceMeters)))
    const nearestGround = a.y + (b.y - a.y) * t
    const reference = getTerrainReferenceHeight(x, z, route, nearestGround, distanceToRoad, roadHalfWidth)
    return height - reference
  }
  const fineWeight = 1 - smooth((edgeDistance - 32) / 23)
  const fineGround = fineWeight > 0 ? getShizuokaRoadsideGroundHeight(x, z) : null
  let rawRelief: number
  if (fineGround === null) rawRelief = getRawRelief(ground, false)
  else if (fineWeight === 1) rawRelief = getRawRelief(fineGround, true)
  else {
    const coarseRelief = getRawRelief(ground, false)
    rawRelief = coarseRelief + (getRawRelief(fineGround, true) - coarseRelief) * fineWeight
  }
  const baseRelief = rawRelief * strength
  return { rawRelief, baseRelief }
}

// 道路の推定縦断を維持し、道路から離れた地表に公開標高の横断変化を加える。
export const getShizuokaTerrainRelief = (
  x: number, z: number, points: readonly RouteSegmentPoint[],
  distanceMeters: number, distanceToRoad: number, roadHalfWidth: number,
) => {
  const edgeDistance = distanceToRoad - roadHalfWidth
  if (edgeDistance <= 3) return 0
  const { rawRelief, baseRelief } = getShizuokaReliefInputs(x, z, points, distanceMeters, distanceToRoad, roadHalfWidth)
  return baseRelief + getShizuokaRoadsideCorrection(x, z, points, edgeDistance, rawRelief, baseRelief)
}
