import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { HILLSIDE_WALL } from './hillsideWall'
import { OBSERVED_DRAINAGE_CHANNEL, OBSERVED_LOW_RETAINING_WALLS } from './roadFixtures'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import { TUNNEL, type RoadPoint } from './route'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import { isNearMappedRoadArea } from './mappedRoadArea'
import { isNearNonForestVegetation } from './vegetationMap'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

const random = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 4.23) * 43758.5453
  return value - Math.floor(value)
}

export interface RoadsideGrassPlant {
  x: number; y: number; z: number; station: number; side: number; edge: number
  yaw: number; scale: number; heightScale: number; shade: number
}

// 折れた細い葉を小さな株にまとめ、遠距離では葉の枚数を減らす。
export const createRoadsideGrassGeometry = (simple: boolean | 'mobile' = false) => {
  const positions: number[] = [], colors: number[] = []
  const base = new Color('#596c3c'), tip = new Color('#96a35c')
  const vertex = (p: Vector3, c: Color) => { positions.push(p.x, p.y, p.z); colors.push(c.r, c.g, c.b) }
  const tufts = simple === 'mobile' ? 5 : simple ? 3 : 5, blades = simple === 'mobile' ? 4 : simple ? 3 : 5
  for (let tuft = 0; tuft < tufts; tuft++) {
    const angle = tuft * 2.39996
    const root = new Vector3(Math.cos(angle) * 0.24, -0.09, Math.sin(angle) * 0.24)
    for (let blade = 0; blade < blades; blade++) {
      const seed = tuft * 31 + blade * 7
      const a = angle + blade * Math.PI * 2 / blades + random(seed + 1) * 0.5
      const forward = new Vector3(Math.cos(a), 0, Math.sin(a))
      const side = new Vector3(-Math.sin(a), 0, Math.cos(a))
      const start = root.clone().addScaledVector(forward, 0.025)
      const end = start.clone().addScaledVector(forward, 0.07 + random(seed + 2) * 0.12)
      end.y = 0.18 + random(seed + 3) * 0.24
      // 省メモリ版は細い葉が画面上で消えないよう、幅を少し広げる。
      const width = (0.009 + random(seed + 4) * 0.008) * (simple === 'mobile' ? 1.8 : 1)
      const left = start.clone().addScaledVector(side, -width), right = start.clone().addScaledVector(side, width)
      const top = base.clone().lerp(tip, 0.62 + random(seed + 5) * 0.38)
      if (simple) { vertex(left, base); vertex(right, base); vertex(end, top); continue }
      const mid = start.clone().lerp(end, 0.55).addScaledVector(forward, -0.018)
      const ml = mid.clone().addScaledVector(side, -width * 0.45)
      const mr = mid.clone().addScaledVector(side, width * 0.45)
      for (const p of [left, right, mr, left, mr, ml]) vertex(p, base.clone().lerp(top, p === left || p === right ? 0 : 0.65))
      vertex(ml, top); vertex(mr, top); vertex(end, top)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

export const isRoadsideGrassClearOfFixtures = (station: number, side: number, edge: number) => {
  if (station >= TUNNEL.fromMeters - 3 && station <= TUNNEL.toMeters + 3) return false
  if (side === HILLSIDE_WALL.side && station >= HILLSIDE_WALL.fromMeters - 2
    && station <= HILLSIDE_WALL.toMeters + 2 && edge < 2.2) return false
  if (OBSERVED_LOW_RETAINING_WALLS.some(w => w.side === side && station >= w.fromDistanceMeters - 2
    && station <= w.toDistanceMeters + 2 && edge < 2.2)) return false
  const channel = OBSERVED_DRAINAGE_CHANNEL
  return !(side === channel.side && station >= channel.fromDistanceMeters - 1
    && station <= channel.toDistanceMeters + 1 && edge < channel.widthMeters + 0.55)
}

// 地図の森林区画と未分類の路肩を対象とする。株間と草丈は推定値。
export function* createRoadsideGrassSteps(
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  isClear: (x: number, z: number, radius: number) => boolean,
  reduced = false,
): Generator<void, RoadsideGrassPlant[], undefined> {
  const plants: RoadsideGrassPlant[] = []
  const rows = [[0.95, 0.95], [1.75, 0.93], [2.65, 0.86], [4.1, 0.78], [6.6, 0.62], [10, 0.42], [15, 0.28]]
  const length = points[points.length - 1].distanceMeters
  let stationIndex = 0
  for (let station = 1; station < length - 1; station += 0.8, stationIndex++) {
    try {
    // 省メモリ版は同じ候補から間引き、道路脇の複数列を残す。
    if (reduced && stationIndex % 2 !== 0) continue
    for (const side of [-1, 1]) for (let row = 0; row < (reduced ? 5 : rows.length); row++) {
      const seed = station * 17.3 + side * 173 + row * 47.1
      const patch = Math.max(0.25, Math.min(1, 0.78 + 0.19 * Math.sin(station / 13 + side)
        + 0.13 * Math.sin(station / 4.7 + side * 2)))
      if (random(seed + 1) > rows[row][1] * patch) continue
      const at = station + (random(seed + 2) - 0.5) * 0.64
      const p = getRoadRenderPointAtDistance(at, points)
      const edge = rows[row][0] + (random(seed + 3) - 0.5) * (row < 3 ? 0.4 : 1.2)
      if (!isRoadsideGrassClearOfFixtures(at, side, edge)) continue
      const lateral = getRoadSurfaceWidthAtDistance(at) / 2 + edge
      const x = p.x - Math.cos(p.heading) * lateral * side
      const z = p.z + Math.sin(p.heading) * lateral * side
      const ground = getTerrainHeight(x, z, points, index)
      const half = getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2
      if (isNearMappedRoadArea(x, z, 0.2) || ground.distanceToRoad < half + 0.55 || Math.abs(ground.distanceMeters - at) > 4
        || !isClear(x, z, 0.45)) continue
      if (isNearNonForestVegetation(x, z)) continue
      const projection = getNearestRouteProjection(x, z, points, index)
      const actualEdge = projection.nearestDistance - half
      const actualSide = Math.sign(projection.signedLateralDistance)
      const y = getTerrainPlacementHeight(x, z, points, index, ground)
      const scale = 0.82 + random(seed + 4) * 0.42
      plants.push({ x, y: y - 0.015, z, station: projection.nearestDistanceMeters, side: actualSide, edge: actualEdge,
        yaw: random(seed + 5) * Math.PI * 2, scale, heightScale: 0.75 + random(seed + 6) * 0.5,
        shade: 0.78 + random(seed + 7) * 0.22 })
    }
    } finally {
      if ((stationIndex + 1) % 4 === 0) yield
    }
  }
  return plants
}

export const createRoadsideGrass = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  isClear: (x: number, z: number, radius: number) => boolean,
  reduced = false,
) => finishIncrementalBuild(createRoadsideGrassSteps(points, index, isClear, reduced))

export const createRoadsideGrassInSlices = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  isClear: (x: number, z: number, radius: number) => boolean,
  reduced = false, options: { maxSliceMs?: number; signal?: AbortSignal } = {},
) => runIncrementalBuild(createRoadsideGrassSteps(points, index, isClear, reduced), options)
