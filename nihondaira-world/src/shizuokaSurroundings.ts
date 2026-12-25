import { BufferGeometry, Float32BufferAttribute } from 'three'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'
import { getLandUseTint } from './landUseTint'
import { getRouteSegmentIndex } from './routeSpatialIndex'
import type { RoadPoint } from './route'
import { getHorizonGroundHeight, getHorizonVertexHeight, getHorizonSeamBounds, HORIZON_HEIGHT_DATUM } from './shizuokaHorizon'
import { HORIZON_GRID as source } from './shizuokaHorizonData'
import { COAST_START_Z, COAST_VERTICES, COAST_INDICES } from './shizuokaCoastData'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementGrid } from './terrainPlacement'
import { TERRAIN_TEXTURE_METERS } from './terrainSurface'
import { getTerrainTint } from './terrainTint'
import { getVegetationGroundTint } from './vegetationGroundTint'

const smooth = (n: number) => {
  const t = Math.max(0, Math.min(1, n))
  return t * t * (3 - 2 * t)
}
const maxX = source.minX + (source.width - 1) * source.step
const maxZ = source.minZ + (source.height - 1) * source.step

// 道路周辺の既存地形と北側遠景の境界を保ち、南・東・西を公開標高へ接続する。
export function* createShizuokaSurroundingsSteps(points: readonly RoadPoint[]) {
  const grid = getTerrainPlacementGrid(points), index = getRouteSegmentIndex(points)
  const bounds = getHorizonSeamBounds(points)
  const east = grid.minX + grid.cellsX * grid.stepX, south = grid.minZ + grid.cellsZ * grid.stepZ
  const coarseX = Array.from({ length: source.width }, (_, i) => source.minX + i * source.step)
  const left = [...coarseX.filter(x => x < grid.minX), grid.minX]
  const right = [east, ...coarseX.filter(x => x > east)]
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = []
  const northCache = new Map<number, number | null>(), localCache = new Map<string, number>()
  const base = (x: number, z: number) => {
    const h = getHorizonGroundHeight(Math.min(x, maxX - 0.00001), Math.min(z, maxZ - 0.00001))
    if (h === null) return null
    const edge = Math.min(x - source.minX, maxX - x, maxZ - z)
    return -85 + (h - HORIZON_HEIGHT_DATUM + 85) * smooth(edge / 160)
  }
  const northDelta = (x: number) => {
    if (northCache.has(x)) return northCache.get(x)!
    const h = base(x, bounds.z)
    const delta = h === null ? null : getHorizonVertexHeight(x, bounds.z, bounds, points, index) - h
    northCache.set(x, delta)
    return delta
  }
  const localHeight = (x: number, z: number) => {
    const key = x + ':' + z
    if (!localCache.has(key)) localCache.set(key, getTerrainHeight(x, z, points, index).height)
    return localCache.get(key)!
  }
  const height = (x: number, z: number) => {
    // 接続線の頂点は既存地形と北側遠景の高さをそのまま使う。
    if (Math.abs(z - bounds.z) < 0.000001)
      return getHorizonVertexHeight(x, bounds.z, bounds, points, index)
    if ((Math.abs(x - grid.minX) < 0.000001 || Math.abs(x - east) < 0.000001) && z <= south + 0.000001
      || Math.abs(z - south) < 0.000001 && x >= grid.minX && x <= east)
      return localHeight(x, z)
    const h = base(x, z)
    if (h === null) return null
    const n = 1 - smooth((z - bounds.z) / 160)
    const nx = Math.max(grid.minX, Math.min(east, x)), nz = Math.max(grid.minZ, Math.min(south, z))
    const distance = Math.hypot(x - nx, z - nz), w = 1 - smooth(distance / 160)
    const nd = n > 0 ? northDelta(x) : 0
    if (nd === null) return null
    let result = h + n * nd
    if (w > 0) {
      const anchor = base(nx, nz), anchorNorth = n > 0 ? northDelta(nx) : 0
      if (anchor === null || anchorNorth === null) return null
      result += w * (localHeight(nx, nz) - anchor - n * anchorNorth)
    }
    return result
  }
  type Vertex = { x: number; index: number; valid: boolean }
  const row = function* (z: number, xs: readonly number[]) {
    const result: Vertex[] = []
    for (let i = 0; i < xs.length; i += 1) {
      const x = xs[i], y = height(x, z), vertexIndex = positions.length / 3
      positions.push(x, y ?? -85, z)
      uvs.push(x / TERRAIN_TEXTURE_METERS, z / TERRAIN_TEXTURE_METERS)
      const a = getTerrainTint(x, z), b = getLandUseTint(x, z), c = getVegetationGroundTint(x, z)
      colors.push(a[0] * b[0] * c[0], a[1] * b[1] * c[1], a[2] * b[2] * c[2])
      result.push({ x, index: vertexIndex, valid: y !== null })
      if ((i + 1) % 64 === 0) yield
    }
    return result
  }
  const stitch = (a: Vertex[], b: Vertex[]) => {
    const tri = (p: Vertex, q: Vertex, r: Vertex) => {
      if (p.valid && q.valid && r.valid) indices.push(p.index, q.index, r.index)
    }
    let i = 0, j = 0
    while (i < a.length - 1 || j < b.length - 1) {
      if (j === b.length - 1 || i < a.length - 1 && a[i + 1].x <= b[j + 1].x) {
        tri(a[i], b[j], a[i + 1]); i++
      } else {
        tri(a[i], b[j], b[j + 1]); j++
      }
    }
  }
  for (const xs of [left, right]) {
    let previous = yield* row(grid.minZ, xs)
    yield
    for (let j = 1; j <= grid.cellsZ; j++) {
      const next = yield* row(grid.minZ + j * grid.stepZ, xs)
      stitch(previous, next); previous = next
      yield
    }
  }
  const localX = Array.from({ length: grid.cellsX + 1 }, (_, i) => grid.minX + i * grid.stepX)
  let previous = yield* row(south, [...left.slice(0, -1), ...localX, ...right.slice(1)])
  yield
  for (let z = source.minZ + Math.ceil((south - source.minZ) / source.step) * source.step; z <= COAST_START_Z; z += source.step) {
    const next = yield* row(z, coarseX)
    stitch(previous, next); previous = next
    yield
  }
  // 南側は行政区域の海岸線で切り抜き、海面まで連続する地表を使う。
  const coastOffset = positions.length / 3
  for (let i = 0; i < COAST_VERTICES.length; i += 3) {
    const x = COAST_VERTICES[i], z = COAST_VERTICES[i + 1], ground = COAST_VERTICES[i + 2]
    const edge = Math.min(x - source.minX, maxX - x, maxZ - z)
    const y = -85 + (ground - HORIZON_HEIGHT_DATUM + 85) * smooth(edge / 160)
    positions.push(x, y, z)
    uvs.push(x / TERRAIN_TEXTURE_METERS, z / TERRAIN_TEXTURE_METERS)
    const a = getTerrainTint(x, z), b = getLandUseTint(x, z), c = getVegetationGroundTint(x, z)
    colors.push(a[0] * b[0] * c[0], a[1] * b[1] * c[1], a[2] * b[2] * c[2])
    if ((i / 3 + 1) % 512 === 0) yield
  }
  for (let i = 0; i < COAST_INDICES.length; i += 1) {
    indices.push(coastOffset + COAST_INDICES[i])
    if ((i + 1) % 4096 === 0) yield
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices); geometry.computeVertexNormals()
  return geometry
}

export const createShizuokaSurroundings = (points: readonly RoadPoint[]) =>
  finishIncrementalBuild(createShizuokaSurroundingsSteps(points))

export const createShizuokaSurroundingsInSlices = (points: readonly RoadPoint[],
  options: { maxSliceMs?: number; signal?: AbortSignal } = {}) =>
  runIncrementalBuild(createShizuokaSurroundingsSteps(points), options)
