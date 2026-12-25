import { getRoadSurfaceWidthAtDistance } from './constants'
import type { RoadPoint } from './route'
import { getHillsideGroundWeight, getHillsideTerrainRise } from './terrainHillside'
import { getTerrainReferenceHeight } from './terrainReferenceHeight'
import { getShizuokaGroundHeight, getShizuokaRoadsideGroundHeight, getShizuokaReliefInputs, getShizuokaTerrainRelief } from './shizuokaTerrain'
import { getTunnelTerrainHeight, isTunnelTerrainInfluence } from './tunnelTerrain'
import { getNearestRouteProjection, type getRouteSegmentIndex } from './routeSpatialIndex'
import { getSummitTerrainHeight } from './summitTerrain'
import { getFoldedTerrainHeight, getNonlocalRoadClearanceWeight } from './foldedTerrain'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getShizuokaCrossSectionDelta, getShizuokaCrossSectionWeight } from './shizuokaCrossSectionTerrain'
import { getDistantTerrainHeight } from './distantTerrain'
import { getSummitRoadGroundHeight } from './summitRoadSurface'
import { SUMMIT_SURFACE_BOUNDARY } from './summitRoadSurfaceData'

export const getBaseTerrainHeight = (
  x: number,
  z: number,
  points: readonly RoadPoint[],
  routeSegmentIndex: ReturnType<typeof getRouteSegmentIndex>,
) => {
  const { nearestDistance, nearestHeight, nearestDistanceMeters, signedLateralDistance } = getNearestRouteProjection(x, z, points, routeSegmentIndex)

  const roadHalfWidth = getRoadSurfaceWidthAtDistance(nearestDistanceMeters) / 2
  const roadEdgeDistance = Math.max(0, nearestDistance - roadHalfWidth)
  const falloff = Math.min(roadEdgeDistance * 0.025, 14)
  const rolling = (Math.sin(x * 0.012) * 0.35 + Math.cos(z * 0.016) * 0.3)
    * Math.min(roadEdgeDistance / 8, 1)
  const hillside = getHillsideTerrainRise(x, z, points, nearestDistance, roadHalfWidth)
  const relief = getShizuokaTerrainRelief(x, z, points, nearestDistanceMeters, nearestDistance, roadHalfWidth)
  let height = getTerrainReferenceHeight(x, z, points, nearestHeight, nearestDistance, roadHalfWidth) - 0.08 - falloff + rolling
    + hillside + relief
  const groundWeight = getHillsideGroundWeight(nearestDistanceMeters, signedLateralDistance, roadHalfWidth)
  if (groundWeight > 0 && getShizuokaGroundHeight(x, z) !== null) {
    const { rawRelief } = getShizuokaReliefInputs(x, z, points, nearestDistanceMeters, nearestDistance, roadHalfWidth)
    height += (rawRelief - hillside - relief) * groundWeight
  }
  if (isTunnelTerrainInfluence(nearestDistanceMeters, nearestDistance)) {
    const ground = getShizuokaRoadsideGroundHeight(x, z) ?? getShizuokaGroundHeight(x, z)
    height = getTunnelTerrainHeight(height, nearestHeight, nearestDistanceMeters, nearestDistance, ground)
  }
  height = getFoldedTerrainHeight(x, z, points, nearestDistance, nearestDistanceMeters, nearestHeight, roadHalfWidth, height)
  height = getSummitTerrainHeight(x, z, points, nearestDistance, roadHalfWidth, height)
  height = getDistantTerrainHeight(x, z, points, nearestDistance, height)
  return {
    height,
    distanceToRoad: nearestDistance,
    distanceMeters: nearestDistanceMeters,
    signedLateralDistance,
  }
}

type CrossSectionAnchor = { height: number; ground: number | null }
const anchorCaches = new WeakMap<readonly RoadPoint[], Map<string, CrossSectionAnchor | null>>()
const getCrossSectionAnchor = (
  station: number, side: number, points: readonly RoadPoint[], index: ReturnType<typeof getRouteSegmentIndex>,
) => {
  let cache = anchorCaches.get(points)
  if (!cache) { cache = new Map(); anchorCaches.set(points, cache) }
  const key = station + ':' + side
  if (cache.has(key)) return cache.get(key)!
  const p = getRoadRenderPointAtDistance(station, points), n = getRoadCorridorNormalAtDistance(points, station)
  const base = getBaseTerrainHeight(p.x + n.x * side * 8, p.z + n.z * side * 8, points, index)
  const anchor = Math.abs(base.distanceMeters - station) <= 4 && Math.sign(base.signedLateralDistance) === side
    ? { height: base.height, ground: getShizuokaRoadsideGroundHeight(p.x + n.x * side * 8, p.z + n.z * side * 8) }
    : null
  cache.set(key, anchor)
  return anchor
}

const getTerrainHeightWithCrossSection = (
  x: number, z: number, points: readonly RoadPoint[], index: ReturnType<typeof getRouteSegmentIndex>,
) => {
  const base = getBaseTerrainHeight(x, z, points, index)
  const station = base.distanceMeters, distance = base.distanceToRoad, side = Math.sign(base.signedLateralDistance)
  const lo = Math.floor(station / 5) * 5, hi = lo + 5
  if (points.length < 2 || !side || lo < points[0].distanceMeters || hi > points[points.length - 1].distanceMeters) return base
  const half = getRoadSurfaceWidthAtDistance(station) / 2
  let weight = getShizuokaCrossSectionWeight(station, distance, half)
  if (weight === 0) return base
  let delta = getShizuokaCrossSectionDelta(station, side * distance)
  if (delta === null) return base
  weight *= getNonlocalRoadClearanceWeight(x, z, points, distance, station)
  if (weight === 0) return base
  const a = getCrossSectionAnchor(lo, side, points, index), b = getCrossSectionAnchor(hi, side, points, index)
  if (a === null || b === null) return base
  const t = (station - lo) / 5
  // 描画位置の2m格子を使い、元中心線と描画中心線の横ずれを反映する。
  const ground = getShizuokaRoadsideGroundHeight(x, z)
  if (ground !== null && a.ground !== null && b.ground !== null) {
    delta = ground - (a.ground + (b.ground - a.ground) * t)
  }
  const anchor = a.height + (b.height - a.height) * t
  const difference = anchor + delta - base.height
  // 切土や近接道路の誤差を急な崖にしないよう、補正量を距離に応じて制限する。
  const limit = 1.2 * Math.abs(distance - 8) + 0.3
  const ratio = Math.abs(difference) / limit
  // 小さな高差はそのまま反映し、上限付近だけ傾きを保って滑らかに収束させる。
  const correction = ratio <= 0.65 ? difference
    : Math.sign(difference) * limit * (0.65 + 0.35 * Math.tanh((ratio - 0.65) / 0.35))
  return { ...base, height: base.height + weight * correction }
}

const summitBounds = SUMMIT_SURFACE_BOUNDARY.flat().reduce((b, [x, z]) => ({
  minX: Math.min(b.minX, x), maxX: Math.max(b.maxX, x),
  minZ: Math.min(b.minZ, z), maxZ: Math.max(b.maxZ, z),
}), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity })

// 始点の後方は道路からの放射状距離で地形が膨らみやすいため、公開地表へ接続する。
const getStartGroundHeight = (x: number, z: number, points: readonly RoadPoint[], ground: ReturnType<typeof getBaseTerrainHeight>) => {
  if (points[0].distanceMeters !== 0 || points[points.length - 1].distanceMeters < 6000 || ground.distanceMeters > 8) return ground
  const first = points[0], next = points[1], dx = next.x - first.x, dz = next.z - first.z
  const length = Math.hypot(dx, dz) || 1, fx = dx / length, fz = dz / length
  const along = -((x - first.x) * fx + (z - first.z) * fz)
  const lateral = Math.abs((x - first.x) * -fz + (z - first.z) * fx)
  const smooth = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t) }
  const weight = smooth(along / 8) * (1 - smooth((along - 25) / 20))
    * (1 - smooth((lateral - 12) / 18)) * (1 - smooth(ground.distanceMeters / 8))
  if (weight === 0) return ground
  const lp = getShizuokaRoadsideGroundHeight(x, z), origin = getShizuokaRoadsideGroundHeight(first.x, first.z)
  if (lp === null || origin === null) return ground
  return { ...ground, height: ground.height + (first.y + lp - origin - ground.height) * weight }
}

const smoothNearRoad = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

// 舗装端を固定し、直近の路外地表に公開LPの横断高差を反映する。
const getNearRoadGroundHeight = (
  x: number, z: number, points: readonly RoadPoint[], ground: ReturnType<typeof getBaseTerrainHeight>,
) => {
  const station = ground.distanceMeters, distance = ground.distanceToRoad
  const side = Math.sign(ground.signedLateralDistance)
  if (!side || station < 45 || distance >= 55 || station - 30 < points[0].distanceMeters
    || station + 30 > points[points.length - 1].distanceMeters) return ground
  const half = getRoadSurfaceWidthAtDistance(station) / 2
  if (distance <= half + 1.5) return ground
  // 山頂舗装とその切土境界には路外補正を加えない。
  const summitGap = Math.hypot(Math.max(summitBounds.minX - x, 0, x - summitBounds.maxX),
    Math.max(summitBounds.minZ - z, 0, z - summitBounds.maxZ))
  const summitClearance = smoothNearRoad((summitGap - 4) / 16)
  if (summitClearance === 0) return ground
  const weight = smoothNearRoad((station - 45) / 30) * getShizuokaCrossSectionWeight(station, 15, half)
    * smoothNearRoad((distance - half - 1.5) / 2.5) * (1 - smoothNearRoad((distance - 32) / 23))
    * getNonlocalRoadClearanceWeight(x, z, points, distance, station) * summitClearance
  if (weight === 0) return ground
  const source = getShizuokaRoadsideGroundHeight(x, z)
  if (source === null) return ground
  const p = getRoadRenderPointAtDistance(station, points)
  const normal = getRoadCorridorNormalAtDistance(points, station)
  const length = Math.hypot(normal.x, normal.z) || 1
  const edge = getShizuokaRoadsideGroundHeight(p.x + normal.x / length * side * half, p.z + normal.z / length * side * half)
  if (edge === null) return ground
  const target = p.y + getRoadCrossfallHeight(side * half, station) - 0.08 + source - edge
  const limit = (distance - half - 1.5) * 0.8
  const difference = target - ground.height
  const ratio = Math.abs(difference) / limit
  const correction = ratio <= 0.65 ? difference
    : Math.sign(difference) * limit * (0.65 + 0.35 * Math.tanh((ratio - 0.65) / 0.35))
  return { ...ground, height: ground.height + weight * correction }
}

// 航空画像で追加した舗装も地形の下に埋まらないよう、外周の近くで滑らかに切土する。
export const getTerrainHeight = (
  x: number, z: number, points: readonly RoadPoint[], index: ReturnType<typeof getRouteSegmentIndex>,
) => {
  const ground = getNearRoadGroundHeight(x, z, points,
    getStartGroundHeight(x, z, points, getTerrainHeightWithCrossSection(x, z, points, index)))
  const margin = 4, b = summitBounds
  if (x < b.minX - margin || x > b.maxX + margin || z < b.minZ - margin || z > b.maxZ + margin
    || points.length < 2 || points[0].distanceMeters > 6590 || points[points.length - 1].distanceMeters < 6710) return ground
  let inside = false, distanceSquared = Infinity
  for (const line of SUMMIT_SURFACE_BOUNDARY) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az
    if ((az > z) !== (bz > z) && x < ax + (z - az) * dx / dz) inside = !inside
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    distanceSquared = Math.min(distanceSquared, (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2)
  }
  if (!inside && distanceSquared >= margin * margin) return ground
  const t = inside ? 0 : Math.sqrt(distanceSquared) / margin
  const weight = 1 - t * t * (3 - 2 * t)
  const target = getSummitRoadGroundHeight(points, x, z) - 0.25
  return { ...ground, height: ground.height + Math.min(0, target - ground.height) * weight }
}

