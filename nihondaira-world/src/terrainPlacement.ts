import { WORLD_CONFIG, getRoadSurfaceWidthAtDistance } from './constants'
import { getTerrainHeight } from './terrainHeight'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'

interface TerrainGrid {
  minX: number
  minZ: number
  stepX: number
  stepZ: number
  cellsX: number
  cellsZ: number
  heights: Map<number, number>
}

const grids = new WeakMap<readonly RoadPoint[], TerrainGrid>()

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
    cellsX, cellsZ, heights: new Map<number, number>() }
  grids.set(points, grid)
  return grid
}

// 道路から離れた植生を、実際に描画する地形三角形の高さに接地させる。
export const getTerrainPlacementHeight = (
  x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  ground: ReturnType<typeof getTerrainHeight>,
) => {
  const roadHalf = getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2
  // 道路脇は切り抜きと側溝を含む専用メッシュを使う。
  if (ground.distanceToRoad <= roadHalf + WORLD_CONFIG.terrainRoadCutMargin + WORLD_CONFIG.terrainCellSize * 2) return ground.height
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
  const vertex = (column: number, row: number) => {
    const key = row * (grid.cellsX + 1) + column
    const cached = grid.heights.get(key)
    if (cached !== undefined) return cached
    const height = getTerrainHeight(grid.minX + column * grid.stepX, grid.minZ + row * grid.stepZ, points, index).height
    grid.heights.set(key, height)
    return height
  }
  const u = gx - ix, v = gz - iz
  const right = vertex(ix + 1, iz), bottom = vertex(ix, iz + 1)
  if (u + v <= 1) return vertex(ix, iz) * (1 - u - v) + right * u + bottom * v
  return vertex(ix + 1, iz + 1) * (u + v - 1) + right * (1 - v) + bottom * (1 - u)
}
