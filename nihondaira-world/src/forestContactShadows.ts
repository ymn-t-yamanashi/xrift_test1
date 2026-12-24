import { BufferGeometry, DataTexture, Float32BufferAttribute, LinearFilter, RGBAFormat, type Sphere, type Vector3 } from 'three'
import { getClippedTerrainCellTriangles, getTerrainPlacementGrid, type TerrainSurfacePoint, type TerrainSurfaceTriangle } from './terrainPlacement'
import { visitTerrainShoulderTriangles } from './terrainShoulderSurface'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'

export const FOREST_CONTACT_LIFT_METERS = 0.015
export const FOREST_CONTACT_CELL_METERS = 64
export const FOREST_CONTACT_DISTANCE_METERS = 85
export const FOREST_CONTACT_CULL_STEP_METERS = 5

// 次の判定までにカメラが移動しても、必要な接地影を除外しない。
export const isForestContactCellVisible = (camera: Vector3, bounds: Sphere) => {
  const distance = FOREST_CONTACT_DISTANCE_METERS + FOREST_CONTACT_CULL_STEP_METERS + bounds.radius
  return camera.distanceToSquared(bounds.center) <= distance * distance
}

export const isForestContactCellVisibleFromEyes = (eyes: readonly Vector3[], bounds: Sphere) => {
  for (const eye of eyes) if (isForestContactCellVisible(eye, bounds)) return true
  return false
}

export interface ForestContactTree {
  position: readonly [number, number, number]
  scale: number
}

const mixVertex = (a: TerrainSurfacePoint, b: TerrainSurfacePoint, t: number): TerrainSurfacePoint => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
})

// 描画済みの三角形を接地影の範囲で切り抜く。
const clip = (polygon: TerrainSurfacePoint[], value: (v: TerrainSurfacePoint) => number) => {
  const result: TerrainSurfacePoint[] = []
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length]
    const va = value(a), vb = value(b)
    if (va >= 0) result.push(a)
    if ((va >= 0) !== (vb >= 0)) result.push(mixVertex(a, b, va / (va - vb)))
  }
  return result
}

// 地形と路肩の描画三角形上に接地影を生成する。
export const createForestContactGeometry = (
  trees: readonly ForestContactTree[], points: readonly RoadPoint[], index: RouteSegmentIndexNode,
) => {
  const grid = getTerrainPlacementGrid(points)
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = []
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
    const append = (triangle: TerrainSurfaceTriangle) => {
      let polygon = clip([...triangle], (v) => v.x - minX)
      polygon = clip(polygon, (v) => maxX - v.x)
      polygon = clip(polygon, (v) => v.z - minZ)
      polygon = clip(polygon, (v) => maxZ - v.z)
      if (polygon.length < 3) return
      const start = vertices.length / 3
      for (const v of polygon) {
        vertices.push(v.x, v.y + FOREST_CONTACT_LIFT_METERS, v.z)
        uvs.push((v.x - minX) / (2 * radius), (v.z - minZ) / (2 * radius))
      }
      for (let i = 1; i < polygon.length - 1; i += 1) indices.push(start, start + i, start + i + 1)
    }
    for (let row = firstZ; row <= lastZ; row += 1) for (let col = firstX; col <= lastX; col += 1) {
      for (const triangle of getClippedTerrainCellTriangles(grid, col, row, points, index)) append(triangle)
    }
    visitTerrainShoulderTriangles(minX, maxX, minZ, maxZ, points, index, append)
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
