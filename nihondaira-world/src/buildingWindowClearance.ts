import { getClippedTerrainCellTriangles, getTerrainPlacementGrid, type TerrainSurfaceTriangle } from './terrainPlacement'
import { visitTerrainShoulderTriangles } from './terrainShoulderSurface'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'
import type { BufferGeometry } from 'three'

type Point = readonly [number, number]
type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number }
export const BUILDING_WINDOW_DETAIL_ROAD_DISTANCE = 60

// 外枠を壁から出し、ガラスとの間に奥行きのある見込み面を作る。
export const getBuildingWindowRecess = (left: number, right: number, low: number) => {
  const ring = (a: number, b: number, bottom: number, top: number, inset: number) =>
    [[a, bottom, inset], [b, bottom, inset], [b, top, inset], [a, top, inset]] as const
  return {
    wall: ring(left - 0.055, right + 0.055, low - 0.055, low + 1.205, 0),
    rim: ring(left - 0.055, right + 0.055, low - 0.055, low + 1.205, -0.085),
    pane: ring(left, right, low, low + 1.15, -0.04),
  }
}
const WINDOW_TERRAIN_CELL = 8
// 建物の近くにある描画三角形だけを索引化する。地形の簡略化後の面も含める。
type WindowTerrainIndex = {
  bins: Map<number, number[]>
  key: (x: number, z: number) => number
  trianglePositions: Float32Array
}

export const createWindowTerrainIndex = (surfaces: readonly BufferGeometry[], bounds: readonly Bounds[]) => {
  if (!bounds.length) return { bins: new Map<number, number[]>(), key: () => -1, trianglePositions: new Float32Array() }
  const minX = Math.floor((Math.min(...bounds.map(b => b.minX)) - 1) / WINDOW_TERRAIN_CELL)
  const maxX = Math.floor((Math.max(...bounds.map(b => b.maxX)) + 1) / WINDOW_TERRAIN_CELL)
  const minZ = Math.floor((Math.min(...bounds.map(b => b.minZ)) - 1) / WINDOW_TERRAIN_CELL)
  const maxZ = Math.floor((Math.max(...bounds.map(b => b.maxZ)) + 1) / WINDOW_TERRAIN_CELL)
  const columns = maxX - minX + 1
  const key = (x: number, z: number) => x < minX || x > maxX || z < minZ || z > maxZ
    ? -1 : (z - minZ) * columns + x - minX
  const wanted = new Set<number>(), bins = new Map<number, number[]>(), trianglePositions: number[] = []
  for (const b of bounds) for (let z = Math.floor((b.minZ - 1) / WINDOW_TERRAIN_CELL); z <= Math.floor((b.maxZ + 1) / WINDOW_TERRAIN_CELL); z++)
    for (let x = Math.floor((b.minX - 1) / WINDOW_TERRAIN_CELL); x <= Math.floor((b.maxX + 1) / WINDOW_TERRAIN_CELL); x++)
      wanted.add(key(x, z))
  for (const geometry of surfaces) {
    const p = geometry.getAttribute('position'), index = geometry.getIndex()
    if (!p || !index) continue
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
      const x0 = Math.max(minX, Math.floor(Math.min(p.getX(a), p.getX(b), p.getX(c)) / WINDOW_TERRAIN_CELL))
      const x1 = Math.min(maxX, Math.floor(Math.max(p.getX(a), p.getX(b), p.getX(c)) / WINDOW_TERRAIN_CELL))
      const z0 = Math.max(minZ, Math.floor(Math.min(p.getZ(a), p.getZ(b), p.getZ(c)) / WINDOW_TERRAIN_CELL))
      const z1 = Math.min(maxZ, Math.floor(Math.max(p.getZ(a), p.getZ(b), p.getZ(c)) / WINDOW_TERRAIN_CELL))
      let entry: number | undefined
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const k = key(x, z)
        if (!wanted.has(k)) continue
        if (entry === undefined) {
          entry = trianglePositions.length
          for (const vertex of [a, b, c]) {
            trianglePositions.push(p.getX(vertex), p.getY(vertex), p.getZ(vertex))
          }
        }
        const bucket = bins.get(k)
        if (bucket) bucket.push(entry)
        else bins.set(k, [entry])
      }
    }
  }
  // モバイル描画の軽量化で元ジオメトリのindex/attributeを解放しても、窓判定を続けられるように値を保持する。
  return { bins, key, trianglePositions: new Float32Array(trianglePositions) }
}

export const getRenderedWindowTerrainMaximum = (
  terrain: WindowTerrainIndex, left: Point, right: Point, outward: Point,
) => {
  const depth = 0.12
  const xs = [left[0], right[0], left[0] + outward[0] * depth, right[0] + outward[0] * depth]
  const zs = [left[1], right[1], left[1] + outward[1] * depth, right[1] + outward[1] * depth]
  let maximum = -Infinity
  const seen = new Set<number>()
  for (let z = Math.floor(Math.min(...zs) / WINDOW_TERRAIN_CELL); z <= Math.floor(Math.max(...zs) / WINDOW_TERRAIN_CELL); z++)
    for (let x = Math.floor(Math.min(...xs) / WINDOW_TERRAIN_CELL); x <= Math.floor(Math.max(...xs) / WINDOW_TERRAIN_CELL); x++)
      for (const entry of terrain.bins.get(terrain.key(x, z)) ?? []) {
        if (seen.has(entry)) continue
        seen.add(entry)
        const point = (i: number) => {
          const vertex = entry + i * 3
          return { x: terrain.trianglePositions[vertex], y: terrain.trianglePositions[vertex + 1],
            z: terrain.trianglePositions[vertex + 2] }
        }
        maximum = Math.max(maximum, getWindowTriangleMaximum([point(0), point(1), point(2)], left, right, outward, depth))
      }
  return maximum === -Infinity ? Infinity : maximum
}

// 地形三角形を窓台の長方形で切り、交点も含めた最高点を求める。
export const getWindowTriangleMaximum = (
  triangle: TerrainSurfaceTriangle, left: Point, right: Point, outward: Point, depth: number,
) => {
  const width = Math.hypot(right[0] - left[0], right[1] - left[1])
  if (width < 0.1 || depth <= 0) return -Infinity
  const ux = (right[0] - left[0]) / width, uz = (right[1] - left[1]) / width
  let polygon = triangle.map(p => ({
    u: (p.x - left[0]) * ux + (p.z - left[1]) * uz,
    v: (p.x - left[0]) * outward[0] + (p.z - left[1]) * outward[1], y: p.y,
  }))
  for (const [axis, level, sign] of [['u', 0, 1], ['u', width, -1], ['v', 0, 1], ['v', depth, -1]] as const) {
    const clipped: typeof polygon = []
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length]
      const da = (a[axis] - level) * sign, db = (b[axis] - level) * sign
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db)
        clipped.push({ u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t, y: a.y + (b.y - a.y) * t })
      }
      if (db >= 0) clipped.push(b)
    }
    polygon = clipped
  }
  return polygon.reduce((max, p) => Math.max(max, p.y), -Infinity)
}

export const getWindowTerrainMaximum = (
  left: Point, right: Point, outward: Point, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
) => {
  const depth = 0.12
  const corners = [left, right, [left[0] + outward[0] * depth, left[1] + outward[1] * depth],
    [right[0] + outward[0] * depth, right[1] + outward[1] * depth]]
  const minX = Math.min(...corners.map(p => p[0])), maxX = Math.max(...corners.map(p => p[0]))
  const minZ = Math.min(...corners.map(p => p[1])), maxZ = Math.max(...corners.map(p => p[1]))
  const grid = getTerrainPlacementGrid(points)
  const x0 = Math.max(0, Math.floor((minX - grid.minX) / grid.stepX))
  const x1 = Math.min(grid.cellsX - 1, Math.floor((maxX - grid.minX) / grid.stepX))
  const z0 = Math.max(0, Math.floor((minZ - grid.minZ) / grid.stepZ))
  const z1 = Math.min(grid.cellsZ - 1, Math.floor((maxZ - grid.minZ) / grid.stepZ))
  let maximum = -Infinity
  const visit = (triangle: TerrainSurfaceTriangle) => {
    maximum = Math.max(maximum, getWindowTriangleMaximum(triangle, left, right, outward, depth))
  }
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++)
    for (const triangle of getClippedTerrainCellTriangles(grid, x, z, points, index)) visit(triangle)
  visitTerrainShoulderTriangles(minX, maxX, minZ, maxZ, points, index, visit)
  return maximum === -Infinity ? Infinity : maximum
}

// 窓枠と窓台が地面に埋まらず、隣の建物との間に余裕がある場合だけ配置する。
export const isBuildingWindowClear = (
  left: Point, right: Point, outward: Point, sill: number,
  maximumGround: (left: Point, right: Point, outward: Point) => number,
  blocked: (strip: readonly Point[]) => boolean,
) => {
  const dx = right[0] - left[0], dz = right[1] - left[1], width = Math.hypot(dx, dz)
  if (!Number.isFinite(width) || width < 0.1 || !Number.isFinite(sill)) return false
  const height = maximumGround(left, right, outward)
  if (!Number.isFinite(height) || height > sill - 0.12) return false
  const ux = dx / width * 0.08, uz = dz / width * 0.08
  const strip: Point[] = [
    [left[0] - ux, left[1] - uz], [right[0] + ux, right[1] + uz],
    [right[0] + ux + outward[0] * 0.65, right[1] + uz + outward[1] * 0.65],
    [left[0] - ux + outward[0] * 0.65, left[1] - uz + outward[1] * 0.65],
  ]
  return !blocked(strip)
}
