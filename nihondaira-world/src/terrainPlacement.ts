import { WORLD_CONFIG, getRoadSurfaceWidthAtDistance } from './constants'
import { getTerrainHeight } from './terrainHeight'
import type { RoadPoint } from './route'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { getTerrainMeshVertexHeight, getTerrainShoulderSurfaceHeight } from './terrainShoulderSurface'
import { getTerrainCutClearance, getTerrainCutFraction } from './terrainCut'

export interface TerrainPlacementGrid {
  minX: number
  minZ: number
  stepX: number
  stepZ: number
  cellsX: number
  cellsZ: number
  heights: Map<number, number>
  refinement: Uint8Array
}

// 道路付近の5m格子を2.5mに分割する。隣接する粗い格子には辺の中点を追加する。
export const TERRAIN_REFINEMENT_DISTANCE_METERS = 60
export type TerrainGridPoint = readonly [number, number]
export type TerrainGridTriangle = readonly [TerrainGridPoint, TerrainGridPoint, TerrainGridPoint]
const coarseTriangles: readonly TerrainGridTriangle[] = [
  [[0, 0], [0, 2], [2, 0]], [[2, 0], [0, 2], [2, 2]],
]
const fineTriangles: readonly TerrainGridTriangle[] = [0, 1].flatMap((z) => [0, 1].flatMap((x): TerrainGridTriangle[] => [
  [[x, z], [x, z + 1], [x + 1, z]], [[x + 1, z], [x, z + 1], [x + 1, z + 1]],
]))
const transitionTriangles = Array.from({ length: 16 }, (_, mask): readonly TerrainGridTriangle[] => {
  if (!mask) return coarseTriangles
  const perimeter: TerrainGridPoint[] = [[0, 0]]
  if (mask & 1) perimeter.push([0, 1])
  perimeter.push([0, 2])
  if (mask & 2) perimeter.push([1, 2])
  perimeter.push([2, 2])
  if (mask & 4) perimeter.push([2, 1])
  perimeter.push([2, 0])
  if (mask & 8) perimeter.push([1, 0])
  return perimeter.map((point, i): TerrainGridTriangle => [[1, 1], point, perimeter[(i + 1) % perimeter.length]])
})

const grids = new WeakMap<readonly RoadPoint[], TerrainPlacementGrid>()

export const getTerrainPlacementGrid = (points: readonly RoadPoint[]) => {
  const cached = grids.get(points)
  if (cached) return cached
  const margin = WORLD_CONFIG.terrainMargin
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
  }
  minX -= margin; maxX += margin; minZ -= margin; maxZ += margin
  const cellsX = Math.ceil((maxX - minX) / WORLD_CONFIG.terrainCellSize)
  const cellsZ = Math.ceil((maxZ - minZ) / WORLD_CONFIG.terrainCellSize)
  const grid = { minX, minZ, stepX: (maxX - minX) / cellsX, stepZ: (maxZ - minZ) / cellsZ,
    cellsX, cellsZ, heights: new Map<number, number>(), refinement: new Uint8Array(cellsX * cellsZ) }
  grids.set(points, grid)
  return grid
}

export const getTerrainPlacementGridWindow = (points: readonly RoadPoint[], bounds: {
  minX: number; maxX: number; minZ: number; maxZ: number
}): TerrainPlacementGrid => {
  if (![bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ].every(Number.isFinite)
    || bounds.maxX <= bounds.minX || bounds.maxZ <= bounds.minZ) throw new RangeError('地形ストリーミング範囲が不正です')
  const source = getTerrainPlacementGrid(points)
  const x0 = Math.max(0, Math.floor((bounds.minX - source.minX) / source.stepX))
  const x1 = Math.min(source.cellsX, Math.ceil((bounds.maxX - source.minX) / source.stepX))
  const z0 = Math.max(0, Math.floor((bounds.minZ - source.minZ) / source.stepZ))
  const z1 = Math.min(source.cellsZ, Math.ceil((bounds.maxZ - source.minZ) / source.stepZ))
  if (x1 <= x0 || z1 <= z0) throw new RangeError('地形ストリーミング範囲が道路地形の外です')
  return {
    minX: source.minX + x0 * source.stepX, minZ: source.minZ + z0 * source.stepZ,
    stepX: source.stepX, stepZ: source.stepZ, cellsX: x1 - x0, cellsZ: z1 - z0,
    heights: new Map(), refinement: new Uint8Array((x1 - x0) * (z1 - z0)),
  }
}

// 半格子の整数座標を使い、描画・接地・接地影で同じ三角形を共有する。
export const getTerrainCellTriangles = (
  grid: TerrainPlacementGrid, column: number, row: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
): readonly TerrainGridTriangle[] => {
  const isFine = (col: number, line: number) => {
    if (col < 0 || line < 0 || col >= grid.cellsX || line >= grid.cellsZ) return false
    const key = line * grid.cellsX + col
    if (!grid.refinement[key]) {
      const x = grid.minX + (col + 0.5) * grid.stepX, z = grid.minZ + (line + 0.5) * grid.stepZ
      const distance = getNearestRouteProjection(x, z, points, index).nearestDistance
      grid.refinement[key] = distance <= TERRAIN_REFINEMENT_DISTANCE_METERS ? 2
        : distance <= TERRAIN_REFINEMENT_DISTANCE_METERS + 2 * Math.max(grid.stepX, grid.stepZ) ? 1 : 3
    }
    return grid.refinement[key] === 2
  }
  if (isFine(column, row)) return fineTriangles
  if (grid.refinement[row * grid.cellsX + column] === 3) return coarseTriangles
  const mask = (isFine(column - 1, row) ? 1 : 0) | (isFine(column, row + 1) ? 2 : 0)
    | (isFine(column + 1, row) ? 4 : 0) | (isFine(column, row - 1) ? 8 : 0)
  return transitionTriangles[mask]
}

export const getTerrainGridVertexHeight = (
  grid: TerrainPlacementGrid, halfColumn: number, halfRow: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
) => {
  const key = halfRow * (grid.cellsX * 2 + 1) + halfColumn
  const cached = grid.heights.get(key)
  if (cached !== undefined) return cached
  const height = getTerrainHeight(grid.minX + halfColumn * grid.stepX / 2,
    grid.minZ + halfRow * grid.stepZ / 2, points, index).height
  grid.heights.set(key, height)
  return height
}

export interface TerrainSurfacePoint {
  x: number
  y: number
  z: number
}

interface CutVertex extends TerrainSurfacePoint {
  clearance: number
}

const cutVertices = new WeakMap<TerrainPlacementGrid, Map<number, CutVertex>>()

export type TerrainSurfaceTriangle = readonly [TerrainSurfacePoint, TerrainSurfacePoint, TerrainSurfacePoint]

export const getTerrainTriangleHeight = (x: number, z: number, [a, b, c]: TerrainSurfaceTriangle): number | null => {
  const determinant = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z)
  if (Math.abs(determinant) < 1e-12) return null
  const wa = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / determinant
  const wb = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / determinant
  const wc = 1 - wa - wb
  return Math.min(wa, wb, wc) < -1e-8 ? null : wa * a.y + wb * b.y + wc * c.y
}

// 描画時と同じ境界で切った格子三角形を返す。
export const getClippedTerrainCellTriangles = (
  grid: TerrainPlacementGrid, col: number, row: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  testPoint?: { x: number; z: number },
): TerrainSurfaceTriangle[] => {
  let cache = cutVertices.get(grid)
  if (!cache) { cache = new Map(); cutVertices.set(grid, cache) }
  const vertex = (p: TerrainGridPoint): CutVertex => {
    const hc = col * 2 + p[0], hr = row * 2 + p[1], key = hr * (grid.cellsX * 2 + 1) + hc
    const cached = cache.get(key)
    if (cached) return cached
    const vx = grid.minX + hc * grid.stepX / 2, vz = grid.minZ + hr * grid.stepZ / 2
    const ground = getTerrainHeight(vx, vz, points, index)
    const result = { x: vx, y: getTerrainMeshVertexHeight(vx, vz, points, index, ground), z: vz,
      clearance: getTerrainCutClearance(vx, vz, points, ground) }
    cache.set(key, result)
    return result
  }
  const intersection = (a: CutVertex, b: CutVertex, level: number): CutVertex => {
    const t = getTerrainCutFraction(a.clearance - level, b.clearance - level)
    const vx = a.x + (b.x - a.x) * t, vz = a.z + (b.z - a.z) * t
    const ground = getTerrainHeight(vx, vz, points, index)
    return { x: vx, y: getTerrainMeshVertexHeight(vx, vz, points, index, ground), z: vz, clearance: level }
  }
  const clip = (polygon: CutVertex[], level: number, above: boolean) => {
    const result: CutVertex[] = []
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length]
      const insideA = above ? a.clearance >= level : a.clearance <= level
      const insideB = above ? b.clearance >= level : b.clearance <= level
      if (insideA !== insideB) result.push(intersection(a, b, level))
      if (insideB) result.push(b)
    }
    return result
  }
  const result: TerrainSurfaceTriangle[] = []
  for (const triangle of getTerrainCellTriangles(grid, col, row, points, index)) {
    const corners = triangle.map(vertex)
    // 元の三角形の外側では切り抜き境界の再計算は不要。
    if (testPoint && getTerrainTriangleHeight(testPoint.x, testPoint.z, [corners[0], corners[1], corners[2]]) === null) continue
    const level = WORLD_CONFIG.terrainRoadCutOverlap
    const clipped = clip(corners, 0, true)
    const polygons = corners.every(p => p.clearance >= level) ? [corners]
      : [clip(clipped, level, false), clip(clipped, level, true)]
    for (const polygon of polygons) for (let i = 1; i < polygon.length - 1; i++) {
      result.push([polygon[0], polygon[i], polygon[i + 1]])
    }
  }
  return result
}

export const getClippedTerrainSurfaceHeight = (
  x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
): number | null => {
  const grid = getTerrainPlacementGrid(points)
  const col = Math.floor((x - grid.minX) / grid.stepX), row = Math.floor((z - grid.minZ) / grid.stepZ)
  if (col < 0 || row < 0 || col >= grid.cellsX || row >= grid.cellsZ) return null
  for (const triangle of getClippedTerrainCellTriangles(grid, col, row, points, index, { x, z })) {
    const height = getTerrainTriangleHeight(x, z, triangle)
    if (height !== null) return height
  }
  return null
}

// 道路脇の路肩と切り抜き地形を含め、配置位置を描画面に合わせる。
export const getTerrainPlacementHeight = (
  x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  ground: ReturnType<typeof getTerrainHeight>,
) => {
  const roadHalf = getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2
  const shoulderOuter = roadHalf + WORLD_CONFIG.terrainRoadCutMargin
  if (ground.distanceToRoad <= shoulderOuter + WORLD_CONFIG.terrainCellSize * 2) {
    const shoulder = getTerrainShoulderSurfaceHeight(x, z, points, index)
    const terrain = getClippedTerrainSurfaceHeight(x, z, points, index)
    if (shoulder !== null && terrain !== null) return Math.max(shoulder, terrain)
    return shoulder ?? terrain ?? ground.height
  }
  return getTerrainGridSurfaceHeight(x, z, points, index, ground)
}

// 地形格子の三角形上の高さを補間する。
export const getTerrainGridSurfaceHeight = (
  x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  ground: ReturnType<typeof getTerrainHeight>,
) => {
  const grid = getTerrainPlacementGrid(points)
  const gx = (x - grid.minX) / grid.stepX, gz = (z - grid.minZ) / grid.stepZ
  const ix = Math.floor(gx), iz = Math.floor(gz)
  if (ix < 0 || iz < 0 || ix >= grid.cellsX || iz >= grid.cellsZ) return ground.height
  const u = (gx - ix) * 2, v = (gz - iz) * 2
  for (const [a, b, c] of getTerrainCellTriangles(grid, ix, iz, points, index)) {
    const determinant = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    const wa = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (v - c[1])) / determinant
    const wb = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (v - c[1])) / determinant
    const wc = 1 - wa - wb
    if (wa < -1e-9 || wb < -1e-9 || wc < -1e-9) continue
    const height = (p: TerrainGridPoint) => getTerrainGridVertexHeight(grid, ix * 2 + p[0], iz * 2 + p[1], points, index)
    return wa * height(a) + wb * height(b) + wc * height(c)
  }
  throw new Error('地形三角形が格子を覆っていません')
}
