import { BufferGeometry, DataTexture, Float32BufferAttribute, LinearFilter, RGBAFormat } from 'three'
import { getRoadSurfaceWidthAtDistance, WORLD_CONFIG } from './constants'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainCellTriangles, getTerrainPlacementGrid, type TerrainGridPoint } from './terrainPlacement'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'

export const FOREST_CONTACT_LIFT_METERS = 0.015
export const FOREST_CONTACT_CELL_METERS = 64
export const FOREST_CONTACT_DISTANCE_METERS = 85

export interface ForestContactTree {
  position: readonly [number, number, number]
  scale: number
}

interface Vertex { x: number; y: number; z: number; clearance: number }

const mixVertex = (a: Vertex, b: Vertex, t: number): Vertex => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t, clearance: a.clearance + (b.clearance - a.clearance) * t,
})

// 元の地形三角形を矩形と道路の切り抜き境界でクリップする。
const clip = (polygon: Vertex[], value: (v: Vertex) => number) => {
  const result: Vertex[] = []
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length]
    const va = value(a), vb = value(b)
    if (va >= 0) result.push(a)
    if ((va >= 0) !== (vb >= 0)) result.push(mixVertex(a, b, va / (va - vb)))
  }
  return result
}

// 地形と同じ三角形上に接地影を生成する。道路の切り抜きと重ならない。
export const createForestContactGeometry = (
  trees: readonly ForestContactTree[], points: readonly RoadPoint[], index: RouteSegmentIndexNode,
) => {
  const grid = getTerrainPlacementGrid(points)
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = []
  const cache = new Map<number, Vertex>()
  const vertex = (column: number, row: number): Vertex => {
    const key = row * (grid.cellsX * 2 + 1) + column
    const saved = cache.get(key)
    if (saved) return saved
    const x = grid.minX + column * grid.stepX / 2, z = grid.minZ + row * grid.stepZ / 2
    const ground = getTerrainHeight(x, z, points, index)
    const v = { x, y: ground.height, z,
      clearance: ground.distanceToRoad - getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2 - WORLD_CONFIG.terrainRoadCutMargin }
    cache.set(key, v)
    return v
  }
  for (const tree of trees) {
    const [x, , z] = tree.position
    // 幹の根元から樹冠直下までを薄く覆う。半径は樹形に応じた推定値。
    const radius = tree.scale * (0.57 + 0.07 * Math.sin(x * 0.17 + z * 0.13))
    if (!(radius > 0)) continue
    const minX = x - radius, maxX = x + radius, minZ = z - radius, maxZ = z + radius
    const firstX = Math.max(0, Math.floor((minX - grid.minX) / grid.stepX))
    const lastX = Math.min(grid.cellsX - 1, Math.floor((maxX - grid.minX) / grid.stepX))
    const firstZ = Math.max(0, Math.floor((minZ - grid.minZ) / grid.stepZ))
    const lastZ = Math.min(grid.cellsZ - 1, Math.floor((maxZ - grid.minZ) / grid.stepZ))
    for (let row = firstZ; row <= lastZ; row += 1) for (let col = firstX; col <= lastX; col += 1) {
      const at = (p: TerrainGridPoint) => vertex(col * 2 + p[0], row * 2 + p[1])
      for (const [a, b, c] of getTerrainCellTriangles(grid, col, row, points, index)) {
        const triangle = [at(a), at(b), at(c)]
        let polygon = clip(triangle, (v) => v.clearance)
        polygon = clip(polygon, (v) => v.x - minX)
        polygon = clip(polygon, (v) => maxX - v.x)
        polygon = clip(polygon, (v) => v.z - minZ)
        polygon = clip(polygon, (v) => maxZ - v.z)
        if (polygon.length < 3) continue
        const start = vertices.length / 3
        for (const v of polygon) {
          vertices.push(v.x, v.y + FOREST_CONTACT_LIFT_METERS, v.z)
          uvs.push((v.x - minX) / (2 * radius), (v.z - minZ) / (2 * radius))
        }
        for (let i = 1; i < polygon.length - 1; i += 1) indices.push(start, start + i, start + i + 1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

// 周縁を透明にした小さな共有テクスチャで接地影を滑らかにする。
export const createForestContactTexture = () => {
  const size = 64, pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const u = (x + 0.5) / size * 2 - 1, v = (y + 0.5) / size * 2 - 1
    const r = Math.min(1, Math.hypot(u, v))
    const alpha = 1 - r * r * (3 - 2 * r)
    const i = (y * size + x) * 4
    pixels.set([255, 255, 255, Math.round(alpha * 255)], i)
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}
