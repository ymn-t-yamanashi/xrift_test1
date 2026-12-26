import { appendTerrainShoulderSteps } from './terrainShoulder'
import { getTerrainHeight } from './terrainHeight'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'
import { getTerrainRoadCutDistance } from './terrainCut'
import type { TerrainSurfaceTriangle } from './terrainPlacement'
import { finishIncrementalBuild } from './incrementalBuild'

interface ShoulderSurface {
  vertices: number[]
  terrain: number[]
  drainage: number[]
  uvs: Map<number, [number, number]>
  bins: Map<string, number[]>
}

const surfaces = new WeakMap<readonly RoadPoint[], ShoulderSurface>()
const BIN_SIZE = 5
const binKey = (x: number, z: number) => `${x},${z}`

// 描画に使う路肩の三角形を接地判定でも共有する。
function* createShoulderSurfaceSteps(
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
): Generator<void, ShoulderSurface, undefined> {
  const cached = surfaces.get(points)
  if (cached) return cached
  const vertices: number[] = [], terrain: number[] = [], drainage: number[] = []
  const uvs = new Map<number, [number, number]>(), bins = new Map<string, number[]>()
  const outerHeight = (x: number, z: number) => getTerrainHeight(x, z, points, index).height
  for (const side of [1, -1]) {
    const build = appendTerrainShoulderSteps(points, side, outerHeight, vertices, terrain, drainage, uvs)
    let step = build.next()
    while (!step.done) {
      // A synchronous consumer may finish this same cache while this build is yielded.
      const completed = surfaces.get(points)
      if (completed) return completed
      yield
      step = build.next()
    }
  }
  let triangleCount = 0
  for (const triangles of [terrain, drainage]) {
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3
      const minX = Math.floor(Math.min(vertices[a], vertices[b], vertices[c]) / BIN_SIZE)
      const maxX = Math.floor(Math.max(vertices[a], vertices[b], vertices[c]) / BIN_SIZE)
      const minZ = Math.floor(Math.min(vertices[a + 2], vertices[b + 2], vertices[c + 2]) / BIN_SIZE)
      const maxZ = Math.floor(Math.max(vertices[a + 2], vertices[b + 2], vertices[c + 2]) / BIN_SIZE)
      for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
        const key = binKey(x, z), bucket = bins.get(key)
        if (bucket) bucket.push(a, b, c)
        else bins.set(key, [a, b, c])
      }
      triangleCount += 1
      if (triangleCount % 256 === 0) {
        const completed = surfaces.get(points)
        if (completed) return completed
        yield
      }
    }
  }
  const surface = { vertices, terrain, drainage, uvs, bins }
  surfaces.set(points, surface)
  return surface
}

const getShoulderSurface = (points: readonly RoadPoint[], index: RouteSegmentIndexNode) =>
  finishIncrementalBuild(createShoulderSurfaceSteps(points, index))

export function* prepareTerrainShoulderSurfaceSteps(
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
): Generator<void, void, undefined> {
  if (surfaces.has(points)) return
  yield* createShoulderSurfaceSteps(points, index)
}

export const appendTerrainShoulderSurface = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode, vertices: number[],
  terrain: number[], drainage: number[], uvs: Map<number, [number, number]>,
) => {
  const surface = getShoulderSurface(points, index), offset = vertices.length / 3
  for (const value of surface.vertices) vertices.push(value)
  for (const vertex of surface.terrain) terrain.push(vertex + offset)
  for (const vertex of surface.drainage) drainage.push(vertex + offset)
  for (const [vertex, uv] of surface.uvs) uvs.set(vertex + offset, uv)
}

export const getTerrainShoulderSurfaceHeight = (
  x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
): number | null => {
  const { vertices: v, bins } = getShoulderSurface(points, index)
  const bucket = bins.get(binKey(Math.floor(x / BIN_SIZE), Math.floor(z / BIN_SIZE)))
  if (!bucket) return null
  let height: number | null = null
  const cross = (a: number, b: number, px: number, pz: number) =>
    (v[b] - v[a]) * (pz - v[a + 2]) - (v[b + 2] - v[a + 2]) * (px - v[a])
  for (let i = 0; i < bucket.length; i += 3) {
    const a = bucket[i], b = bucket[i + 1], c = bucket[i + 2]
    const area = cross(a, b, v[c], v[c + 2])
    if (Math.abs(area) < 1e-12) continue
    const wa = cross(b, c, x, z) / area, wb = cross(c, a, x, z) / area, wc = cross(a, b, x, z) / area
    if (Math.min(wa, wb, wc) < -1e-8) continue
    const y = wa * v[a + 1] + wb * v[b + 1] + wc * v[c + 1]
    height = height === null ? y : Math.max(height, y)
  }
  return height
}

export const visitTerrainShoulderTriangles = (
  minX: number, maxX: number, minZ: number, maxZ: number,
  points: readonly RoadPoint[], index: RouteSegmentIndexNode, visit: (triangle: TerrainSurfaceTriangle) => void,
) => {
  const { vertices, bins } = getShoulderSurface(points, index)
  const seen = new Set<string>()
  const point = (i: number) => ({ x: vertices[i], y: vertices[i + 1], z: vertices[i + 2] })
  for (let z = Math.floor(minZ / BIN_SIZE); z <= Math.floor(maxZ / BIN_SIZE); z++) {
    for (let x = Math.floor(minX / BIN_SIZE); x <= Math.floor(maxX / BIN_SIZE); x++) {
      const bucket = bins.get(binKey(x, z))
      if (!bucket) continue
      for (let i = 0; i < bucket.length; i += 3) {
        const [a, b, c] = [bucket[i], bucket[i + 1], bucket[i + 2]]
        const key = `${a}:${b}:${c}`
        if (seen.has(key)) continue
        seen.add(key)
        const triangle: TerrainSurfaceTriangle = [point(a), point(b), point(c)]
        if (Math.max(...triangle.map(p => p.x)) < minX || Math.min(...triangle.map(p => p.x)) > maxX
          || Math.max(...triangle.map(p => p.z)) < minZ || Math.min(...triangle.map(p => p.z)) > maxZ) continue
        visit(triangle)
      }
    }
  }
}

// 重なり部分の格子頂点を路肩の下に収め、切り抜き境界の段差を抑える。
export const getTerrainMeshVertexHeight = (
  x: number, z: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  ground: ReturnType<typeof getTerrainHeight>,
) => {
  if (ground.distanceToRoad > getTerrainRoadCutDistance(ground.distanceMeters) + 2) return ground.height
  const shoulder = getTerrainShoulderSurfaceHeight(x, z, points, index)
  return shoulder === null ? ground.height : Math.min(ground.height, shoulder - 0.01)
}
