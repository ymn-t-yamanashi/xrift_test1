import { getNearestRouteProjection, type RouteSegmentIndexNode, type RouteSegmentPoint } from './routeSpatialIndex'
import { WORLD_CONFIG } from './constants'

const GRID_STEP = 20
const GRID_PADDING = 240
const BLUR_RADIUS = 15
const BLUR_SIGMA = 5
interface HeightGrid { x: number; z: number; width: number; depth: number; values: Float64Array }
const grids = new WeakMap<readonly RouteSegmentPoint[], HeightGrid>()

// 道路が折り返して近づく場所では、最寄り区間の切替が地表に崖を作る。
// 道路の外側で使う基準高さを格子上で平滑化する。
const createHeightGrid = (points: readonly RouteSegmentPoint[], index: RouteSegmentIndexNode): HeightGrid => {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x)
    minZ = Math.min(minZ, point.z); maxZ = Math.max(maxZ, point.z)
  }
  const x = Math.floor((minX - GRID_PADDING) / GRID_STEP) * GRID_STEP
  const z = Math.floor((minZ - GRID_PADDING) / GRID_STEP) * GRID_STEP
  const width = Math.ceil((maxX + GRID_PADDING - x) / GRID_STEP) + 1
  const depth = Math.ceil((maxZ + GRID_PADDING - z) / GRID_STEP) + 1
  const raw = new Float64Array(width * depth)
  for (let row = 0; row < depth; row += 1) for (let col = 0; col < width; col += 1) {
    raw[row * width + col] = getNearestRouteProjection(x + col * GRID_STEP, z + row * GRID_STEP, points, index).nearestHeight
  }
  const weights = Array.from({ length: BLUR_RADIUS * 2 + 1 }, (_, i) =>
    Math.exp(-((i - BLUR_RADIUS) ** 2) / (2 * BLUR_SIGMA ** 2)))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const horizontal = new Float64Array(raw.length), values = new Float64Array(raw.length)
  for (let row = 0; row < depth; row += 1) for (let col = 0; col < width; col += 1) {
    let sum = 0
    for (let k = -BLUR_RADIUS; k <= BLUR_RADIUS; k += 1) {
      sum += raw[row * width + Math.max(0, Math.min(width - 1, col + k))] * weights[k + BLUR_RADIUS]
    }
    horizontal[row * width + col] = sum / total
  }
  for (let row = 0; row < depth; row += 1) for (let col = 0; col < width; col += 1) {
    let sum = 0
    for (let k = -BLUR_RADIUS; k <= BLUR_RADIUS; k += 1) {
      sum += horizontal[Math.max(0, Math.min(depth - 1, row + k)) * width + col] * weights[k + BLUR_RADIUS]
    }
    values[row * width + col] = sum / total
  }
  return { x, z, width, depth, values }
}

export const getTerrainReferenceHeight = (
  x: number, z: number, points: readonly RouteSegmentPoint[], index: RouteSegmentIndexNode,
  nearestHeight: number, nearestDistance: number, roadHalfWidth: number,
) => {
  const blend = Math.max(0, Math.min(1,
    (nearestDistance - roadHalfWidth - WORLD_CONFIG.terrainRoadCutMargin) / 60))
  if (blend === 0) return nearestHeight
  let grid = grids.get(points)
  if (!grid) {
    grid = createHeightGrid(points, index)
    grids.set(points, grid)
  }
  const gx = Math.max(0, Math.min(grid.width - 1, (x - grid.x) / GRID_STEP))
  const gz = Math.max(0, Math.min(grid.depth - 1, (z - grid.z) / GRID_STEP))
  const col = Math.min(grid.width - 2, Math.floor(gx)), row = Math.min(grid.depth - 2, Math.floor(gz))
  const u = gx - col, v = gz - row, offset = row * grid.width + col
  const a = grid.values[offset] * (1 - u) + grid.values[offset + 1] * u
  const b = grid.values[offset + grid.width] * (1 - u) + grid.values[offset + grid.width + 1] * u
  const smoothed = a * (1 - v) + b * v
  const weight = blend * blend * (3 - 2 * blend)
  return nearestHeight + (smoothed - nearestHeight) * weight
}
