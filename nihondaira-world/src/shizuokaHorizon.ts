import { BufferGeometry, Float32BufferAttribute } from 'three'
import { WORLD_CONFIG } from './constants'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'
import { getLandUseTint } from './landUseTint'
import { getVegetationGroundTint } from './vegetationGroundTint'
import { getRouteSegmentIndex, type RouteSegmentIndexNode } from './routeSpatialIndex'
import type { RoadPoint } from './route'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainTint } from './terrainTint'
import { TERRAIN_TEXTURE_METERS } from './terrainSurface'
import { HORIZON_GRID as grid, HORIZON_HEIGHTS } from './shizuokaHorizonData'

// 道路起点の公開地表標高。道路の相対高さは別途維持する。
export const HORIZON_HEIGHT_DATUM = 73.09
const smooth = (n: number) => {
  const t = Math.max(0, Math.min(1, n))
  return t * t * (3 - 2 * t)
}

export const getHorizonGroundHeight = (x: number, z: number): number | null => {
  const u = (x - grid.minX) / grid.step, v = (z - grid.minZ) / grid.step
  const i = Math.floor(u), j = Math.floor(v)
  if (i < 0 || j < 0 || i >= grid.width - 1 || j >= grid.height - 1) return null
  const a = HORIZON_HEIGHTS[j * grid.width + i], b = HORIZON_HEIGHTS[j * grid.width + i + 1]
  const c = HORIZON_HEIGHTS[(j + 1) * grid.width + i], d = HORIZON_HEIGHTS[(j + 1) * grid.width + i + 1]
  if ([a, b, c, d].includes(-32768)) return null
  const fx = u - i, fz = v - j
  return ((a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz) / 10
}

export const getHorizonSeamBounds = (points: readonly RoadPoint[]) => {
  const margin = WORLD_CONFIG.terrainMargin
  return points.reduce((b, p) => ({
    minX: Math.min(b.minX, p.x - margin), maxX: Math.max(b.maxX, p.x + margin),
    z: Math.min(b.z, p.z - margin),
  }), { minX: Infinity, maxX: -Infinity, z: Infinity })
}

export const getHorizonVertexHeight = (x: number, z: number, bounds: ReturnType<typeof getHorizonSeamBounds>,
  points: readonly RoadPoint[], routeIndex: RouteSegmentIndexNode) => {
  const ground = getHorizonGroundHeight(Math.min(x, grid.minX + (grid.width - 1) * grid.step - 0.001),
    Math.min(z, grid.minZ + (grid.height - 1) * grid.step - 0.001))
  if (ground === null) throw new Error('北側遠景の標高が欠損しています')
  let height = ground - HORIZON_HEIGHT_DATUM
  const clampedX = Math.max(bounds.minX, Math.min(bounds.maxX, x))
  const localZ = Math.max(-220, z)
  if (z > bounds.z - 160) {
    const localGround = getHorizonGroundHeight(clampedX, localZ)
    if (localGround === null) throw new Error('遠景の接続標高が欠損しています')
    const local = getTerrainHeight(clampedX, localZ, points, routeIndex).height
    height += (local - (localGround - HORIZON_HEIGHT_DATUM)) * smooth((z - bounds.z + 160) / 160)
  }
  const sideDistance = x < bounds.minX ? bounds.minX - x : Math.max(0, x - bounds.maxX)
  const sideFade = sideDistance ? 1 - smooth(sideDistance / 500) * smooth((z - bounds.z + 160) / 160) : 1
  const edge = Math.min(x - grid.minX, grid.minX + (grid.width - 1) * grid.step - x, z - grid.minZ)
  return -85 + (height + 85) * smooth(edge / 160) * sideFade
}

// 通常の20m格子の三角面に樹木を接地する。接続直前の細分面は対象外とする。
export const getHorizonPlacementHeight = (x: number, z: number, bounds: ReturnType<typeof getHorizonSeamBounds>,
  points: readonly RoadPoint[], routeIndex: RouteSegmentIndexNode): number | null => {
  const i = Math.floor((x - grid.minX) / grid.step), j = Math.floor((z - grid.minZ) / grid.step)
  const x0 = grid.minX + i * grid.step, z0 = grid.minZ + j * grid.step
  if (i < 0 || i >= grid.width - 1 || j < 0 || z0 + grid.step >= bounds.z - 20) return null
  const x1 = x0 + grid.step, z1 = z0 + grid.step
  const fx = (x - x0) / grid.step, fz = (z - z0) / grid.step
  const a = getHorizonVertexHeight(x0, z0, bounds, points, routeIndex)
  const b = getHorizonVertexHeight(x1, z0, bounds, points, routeIndex)
  const c = getHorizonVertexHeight(x0, z1, bounds, points, routeIndex)
  const d = getHorizonVertexHeight(x1, z1, bounds, points, routeIndex)
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz)
}

// 北側遠景は公開地表を使用し、既存地形との接続部で相対高さを連続させる。
export function* createShizuokaHorizonGeometrySteps(points: readonly RoadPoint[]) {
  const bounds = getHorizonSeamBounds(points)
  const routeIndex = getRouteSegmentIndex(points)
  if (bounds.z <= grid.minZ + 160 || bounds.z >= grid.minZ + (grid.height - 1) * grid.step
    || bounds.minX <= grid.minX || bounds.maxX >= grid.minX + (grid.width - 1) * grid.step) {
    throw new Error('北側遠景の公開標高範囲が既存地形に接続していません')
  }
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = []
  const coarseX = Array.from({ length: grid.width }, (_, i) => grid.minX + i * grid.step)
  const terrainColumns = Math.ceil((bounds.maxX - bounds.minX) / WORLD_CONFIG.terrainCellSize)
  const fineX = [...coarseX.filter((x) => x < bounds.minX),
    ...Array.from({ length: terrainColumns + 1 }, (_, i) => bounds.minX + (bounds.maxX - bounds.minX) * i / terrainColumns),
    ...coarseX.filter((x) => x > bounds.maxX)]
  type HorizonVertex = { x: number; index: number }
  const appendRow = function* (z: number, xs: number[]): Generator<void, HorizonVertex[], unknown> {
    const row: Array<{ x: number; index: number }> = []
    for (let i = 0; i < xs.length; i += 1) {
      const x = xs[i], height = getHorizonVertexHeight(x, z, bounds, points, routeIndex)
      const index = positions.length / 3
      positions.push(x, height, z)
      uvs.push(x / TERRAIN_TEXTURE_METERS, z / TERRAIN_TEXTURE_METERS)
      const tint = getTerrainTint(x, z), land = getLandUseTint(x, z)
      const vegetation = getVegetationGroundTint(x, z)
      colors.push(tint[0] * land[0] * vegetation[0], tint[1] * land[1] * vegetation[1], tint[2] * land[2] * vegetation[2])
      row.push({ x, index })
      if ((i + 1) % 64 === 0) yield
    }
    return row
  }
  const stitch = (a: HorizonVertex[], b: HorizonVertex[]) => {
    let i = 0, j = 0
    while (i < a.length - 1 || j < b.length - 1) {
      if (j === b.length - 1 || (i < a.length - 1 && a[i + 1].x <= b[j + 1].x)) {
        indices.push(a[i].index, b[j].index, a[i + 1].index)
        i++
      } else {
        indices.push(a[i].index, b[j].index, b[j + 1].index)
        j++
      }
    }
  }
  let previous = yield* appendRow(grid.minZ, coarseX)
  for (let z = grid.minZ + grid.step; z < bounds.z - 20; z += grid.step) {
    const row = yield* appendRow(z, coarseX)
    stitch(previous, row)
    previous = row
    yield
  }
  for (const [z, xs] of [[bounds.z - 10, coarseX], [bounds.z - 5, fineX], [bounds.z, fineX]] as const) {
    const row = yield* appendRow(z, xs)
    stitch(previous, row)
    previous = row
    yield
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export const createShizuokaHorizonGeometry = (points: readonly RoadPoint[]) =>
  finishIncrementalBuild(createShizuokaHorizonGeometrySteps(points))

export const createShizuokaHorizonGeometryInSlices = (points: readonly RoadPoint[],
  options: { maxSliceMs?: number; signal?: AbortSignal } = {}) =>
  runIncrementalBuild(createShizuokaHorizonGeometrySteps(points), options)
