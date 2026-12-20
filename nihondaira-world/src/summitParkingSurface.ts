import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { SUMMIT_PARKING_PROTOTYPE } from './roadFixtures'
import { getSummitParkingLayout } from './summitFacilities'
import { createRouteSegmentIndex } from './routeSpatialIndex'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import type { RoadPoint } from './route'

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

const geometry = (positions: number[], indices: number[], uvs?: number[]) => {
  const result = new BufferGeometry()
  result.setAttribute('position', new Float32BufferAttribute(positions, 3))
  if (uvs) result.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  result.setIndex(indices)
  result.computeVertexNormals()
  return result
}

// 路面と区画線を同じ格子から作り、駐車場を描画地表へ接続する。
export const createSummitParkingSurface = (points: readonly RoadPoint[]) => {
  const layout = getSummitParkingLayout(points), spec = SUMMIT_PARKING_PROTOTYPE
  const index = createRouteSegmentIndex(points), end = points[points.length - 1]
  const minX = -layout.widthMeters / 2, maxX = layout.widthMeters / 2
  const minZ = -spec.centerOffsetFromRouteEndMeters, maxZ = layout.depthMeters / 2
  const columns = Math.ceil(maxX - minX), rows = Math.ceil(maxZ - minZ)
  const stepX = (maxX - minX) / columns, stepZ = (maxZ - minZ) / rows
  const heights = new Float64Array((columns + 1) * (rows + 1))
  const positions: number[] = [], indices: number[] = [], uvs: number[] = []
  const cos = Math.cos(layout.heading), sin = Math.sin(layout.heading)
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const x = minX + col * stepX, z = minZ + row * stepZ
    const wx = layout.centerX + x * cos + z * sin
    const wz = layout.centerZ - x * sin + z * cos
    const ground = getTerrainHeight(wx, wz, points, index)
    const surface = getTerrainPlacementHeight(wx, wz, points, index, ground) + 0.10 - layout.centerY
    const half = getRoadSurfaceWidthAtDistance(end.distanceMeters) / 2
    const join = (1 - smooth((z - minZ) / 3)) * (1 - smooth((Math.abs(x) - half) / 2))
    const road = end.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(
      Math.max(-half, Math.min(half, -x)), end.distanceMeters) - layout.centerY
    const y = surface + (road - surface) * join
    heights[row * (columns + 1) + col] = y
    positions.push(x, y, z)
    uvs.push(x / 12, z / 12)
    if (row < rows && col < columns) {
      const a = row * (columns + 1) + col, b = a + 1, c = a + columns + 1, d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const heightAt = (x: number, z: number) => {
    const u = Math.max(0, Math.min(columns, (x - minX) / stepX))
    const v = Math.max(0, Math.min(rows, (z - minZ) / stepZ))
    const col = Math.min(columns - 1, Math.floor(u)), row = Math.min(rows - 1, Math.floor(v))
    const fx = u - col, fz = v - row, a = row * (columns + 1) + col
    const h0 = heights[a], h1 = heights[a + 1], h2 = heights[a + columns + 1], h3 = heights[a + columns + 2]
    return fx + fz <= 1 ? h0 + fx * (h1 - h0) + fz * (h2 - h0)
      : h3 + (1 - fx) * (h2 - h3) + (1 - fz) * (h1 - h3)
  }
  // 舗装の縁を地中へ延ばし、斜面上の薄い端面を塞ぐ。
  const skirt = (x0: number, z0: number, x1: number, z1: number) => {
    const a = positions.length / 3, y0 = heightAt(x0, z0), y1 = heightAt(x1, z1)
    positions.push(x0, y0, z0, x1, y1, z1, x0, y0 - 0.4, z0, x1, y1 - 0.4, z1)
    uvs.push(0, 0, 1, 0, 0, 0.04, 1, 0.04)
    indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
  }
  for (let row = 0; row < rows; row++) {
    const z = minZ + row * stepZ
    skirt(minX, z + stepZ, minX, z); skirt(maxX, z, maxX, z + stepZ)
  }
  for (let col = 0; col < columns; col++) {
    const x = minX + col * stepX
    skirt(x + stepX, maxZ, x, maxZ)
  }
  const paintPositions: number[] = [], paintIndices: number[] = []
  const strip = (x: number, z: number, width: number, depth: number) => {
    const nx = Math.ceil(width / 0.5), nz = Math.ceil(depth / 0.5)
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = paintPositions.length / 3
      for (const [u, v] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
        const px = x - width / 2 + width * u / nx, pz = z - depth / 2 + depth * v / nz
        paintPositions.push(px, heightAt(px, pz) + 0.015, pz)
      }
      paintIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const aisle = spec.aisleWidthMeters / 2, outer = aisle + spec.stallDepthMeters
  const start = -layout.depthMeters / 2 + spec.stallStartOffsetMeters
  const length = spec.stallCountPerSide * spec.stallWidthMeters
  for (const side of [-1, 1]) {
    strip(side * aisle, start + length / 2, 0.12, length)
    strip(side * outer, start + length / 2, 0.12, length)
    for (let i = 0; i <= spec.stallCountPerSide; i++)
      strip(side * (aisle + spec.stallDepthMeters / 2), start + i * spec.stallWidthMeters, spec.stallDepthMeters, 0.12)
  }
  return { layout, heightAt, surface: geometry(positions, indices, uvs), markings: geometry(paintPositions, paintIndices) }
}
