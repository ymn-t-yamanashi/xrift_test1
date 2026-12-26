import { BufferAttribute, BufferGeometry } from 'three'
import { WORLD_CONFIG } from './constants'
import { getRouteSegmentIndex } from './routeSpatialIndex'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainCellTriangles, getTerrainPlacementGrid, type TerrainGridPoint } from './terrainPlacement'
import { getTerrainCutClearance, getTerrainCutFraction } from './terrainCut'
import { getTerrainSlopeTint, getTerrainTint } from './terrainTint'
import { TERRAIN_TEXTURE_METERS } from './terrainSurface'
import { getLandUseTint } from './landUseTint'
import { createDrainageGeometry } from './terrainShoulder'
import { appendTerrainShoulderSurface, getTerrainMeshVertexHeight, prepareTerrainShoulderSurfaceSteps } from './terrainShoulderSurface'
import { getVegetationGroundTint } from './vegetationGroundTint'
import type { RoadPoint } from './route'
import { createDistantTerrainGeometrySteps } from './terrainSimplification'
import { createBudgetTerrainGeometrySteps } from './terrainBudget'
import { copyFloat32Steps, copyUint32Steps, finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

export type TerrainGeometryResult = {
  terrain: BufferGeometry
  drainage: BufferGeometry
  distant: BufferGeometry | null
  canopySurface: BufferGeometry | null
  collisionSurface: BufferGeometry | null
}

function* computeTerrainNormalsSteps(geometry: BufferGeometry): Generator<void, void, undefined> {
  const position = geometry.getAttribute('position'), index = geometry.getIndex()
  if (!index) throw new Error('地形法線を生成するインデックスがありません')
  const normals = new Float32Array(position.count * 3)
  for (let triangle = 0; triangle < index.count; triangle += 3) {
    const a = index.getX(triangle), b = index.getX(triangle + 1), c = index.getX(triangle + 2)
    const abx = position.getX(a) - position.getX(b)
    const aby = position.getY(a) - position.getY(b)
    const abz = position.getZ(a) - position.getZ(b)
    const cbx = position.getX(c) - position.getX(b)
    const cby = position.getY(c) - position.getY(b)
    const cbz = position.getZ(c) - position.getZ(b)
    const nx = cby * abz - cbz * aby
    const ny = cbz * abx - cbx * abz
    const nz = cbx * aby - cby * abx
    for (const vertex of [a, b, c]) {
      const offset = vertex * 3
      normals[offset] += nx
      normals[offset + 1] += ny
      normals[offset + 2] += nz
    }
    if ((triangle / 3 + 1) % 512 === 0) yield
  }
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  for (let vertex = 0; vertex < position.count; vertex++) {
    const offset = vertex * 3
    const length = Math.hypot(normals[offset], normals[offset + 1], normals[offset + 2]) || 1
    normals[offset] /= length
    normals[offset + 1] /= length
    normals[offset + 2] /= length
    if ((vertex + 1) % 4096 === 0) yield
  }
}

export function* createTerrainGeometrySteps(
  points: readonly RoadPoint[], includeDistant = false, budget = false,
): Generator<void, TerrainGeometryResult, undefined> {
  const routeSegmentIndex = getRouteSegmentIndex(points)
  yield* prepareTerrainShoulderSurfaceSteps(points, routeSegmentIndex)
  const grid = getTerrainPlacementGrid(points)
  const { cellsX, cellsZ } = grid
  let vertices: number[] = []
  let indices: number[] = []
  const roadDistances: number[] = []
  let roadClearances: number[] = []
  let clippedEdgeVertices = new Map<string, number>()
  const cellStarts = includeDistant ? new Uint32Array(cellsX * cellsZ + 1) : null
  for (let zIndex = 0; zIndex <= cellsZ; zIndex += 1) {
    for (let xIndex = 0; xIndex <= cellsX; xIndex += 1) {
      const x = grid.minX + xIndex * grid.stepX
      const z = grid.minZ + zIndex * grid.stepZ
      const terrainSample = getTerrainHeight(x, z, points, routeSegmentIndex)
      vertices.push(x, getTerrainMeshVertexHeight(x, z, points, routeSegmentIndex, terrainSample), z)
      roadDistances.push(terrainSample.distanceToRoad)
      roadClearances.push(getTerrainCutClearance(x, z, points, terrainSample))
      if ((xIndex + 1) % 4 === 0) yield
    }
    yield
  }

  const addedGridVertices = new Map<number, number>()
  const getGridVertex = (halfColumn: number, halfRow: number) => {
    if (halfColumn % 2 === 0 && halfRow % 2 === 0) return halfRow / 2 * (cellsX + 1) + halfColumn / 2
    const key = halfRow * (cellsX * 2 + 1) + halfColumn
    const cached = addedGridVertices.get(key)
    if (cached !== undefined) return cached
    const x = grid.minX + halfColumn * grid.stepX / 2, z = grid.minZ + halfRow * grid.stepZ / 2
    const sample = getTerrainHeight(x, z, points, routeSegmentIndex)
    const vertex = vertices.length / 3
    vertices.push(x, getTerrainMeshVertexHeight(x, z, points, routeSegmentIndex, sample), z)
    roadDistances[vertex] = sample.distanceToRoad
    roadClearances[vertex] = getTerrainCutClearance(x, z, points, sample)
    addedGridVertices.set(key, vertex)
    return vertex
  }

  const getClippedEdgeVertex = (firstIndex: number, secondIndex: number, level: number) => {
    const lowIndex = Math.min(firstIndex, secondIndex)
    const highIndex = Math.max(firstIndex, secondIndex)
    const key = `${lowIndex}:${highIndex}:${level}`
    const existingIndex = clippedEdgeVertices.get(key)
    if (existingIndex !== undefined) return existingIndex

    const lowOffset = lowIndex * 3
    const highOffset = highIndex * 3
    const lowClearance = roadClearances[lowIndex]
    const highClearance = roadClearances[highIndex]
    const fraction = getTerrainCutFraction(lowClearance - level, highClearance - level)
    const clippedIndex = vertices.length / 3
    const x = vertices[lowOffset] + (vertices[highOffset] - vertices[lowOffset]) * fraction
    const z = vertices[lowOffset + 2] + (vertices[highOffset + 2] - vertices[lowOffset + 2]) * fraction
    // 急な斜面では格子点間の高さ補間が路肩との接続に合わないため境界で再取得する。
    const ground = getTerrainHeight(x, z, points, routeSegmentIndex)
    const y = getTerrainMeshVertexHeight(x, z, points, routeSegmentIndex, ground)
    vertices.push(x, y, z)
    roadDistances[clippedIndex] = level
    roadClearances[clippedIndex] = level
    clippedEdgeVertices.set(key, clippedIndex)
    return clippedIndex
  }

  const appendTerrainTriangle = (triangle: [number, number, number]) => {
    const clearance = (i: number) => roadClearances[i]
    if (triangle.every(i => clearance(i) >= WORLD_CONFIG.terrainRoadCutOverlap)) {
      indices.push(...triangle)
      return
    }
    if (triangle.every(i => clearance(i) < 0)) return
    const clip = (polygon: number[], level: number, above: boolean) => {
      const result: number[] = []
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i], b = polygon[(i + 1) % polygon.length]
        const insideA = above ? clearance(a) >= level : clearance(a) <= level
        const insideB = above ? clearance(b) >= level : clearance(b) <= level
        if (insideA !== insideB) result.push(getClippedEdgeVertex(a, b, level))
        if (insideB) result.push(b)
      }
      return result
    }
    const clipped = clip(triangle, 0, true)
    // 路肩との重なりを外端で分割し、急斜面の三角形が路肩へ突き出すのを防ぐ。
    const level = WORLD_CONFIG.terrainRoadCutOverlap
    for (const polygon of [clip(clipped, level, false), clip(clipped, level, true)]) {
      for (let i = 1; i < polygon.length - 1; i++) indices.push(polygon[0], polygon[i], polygon[i + 1])
    }
  }

  for (let zIndex = 0; zIndex < cellsZ; zIndex += 1) {
    for (let xIndex = 0; xIndex < cellsX; xIndex += 1) {
      if (cellStarts) cellStarts[zIndex * cellsX + xIndex] = indices.length
      const vertex = (p: TerrainGridPoint) => getGridVertex(xIndex * 2 + p[0], zIndex * 2 + p[1])
      for (const [a, b, c] of getTerrainCellTriangles(grid, xIndex, zIndex, points, routeSegmentIndex)) {
        appendTerrainTriangle([vertex(a), vertex(b), vertex(c)])
      }
      if ((xIndex + 1) % 4 === 0) yield
    }
    yield
  }
  if (cellStarts) cellStarts[cellsX * cellsZ] = indices.length

  const channelIndices: number[] = []
  const channelUvs = new Map<number, [number, number]>()
  appendTerrainShoulderSurface(points, routeSegmentIndex, vertices, indices, channelIndices, channelUvs)
  const drainageGeometry = createDrainageGeometry(vertices, channelIndices, channelUvs)

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(yield* copyFloat32Steps(vertices), 3))
  // Drop the large staging arrays before allocating normals and simplified terrain variants.
  vertices = []
  geometry.setIndex(new BufferAttribute(yield* copyUint32Steps(indices), 1))
  indices = []
  roadClearances = []
  clippedEdgeVertices = new Map()
  yield* computeTerrainNormalsSteps(geometry)
  const normals = geometry.getAttribute('normal')
  const position = geometry.getAttribute('position')
  const uvs = new Float32Array(position.count * 2)
  const colors = new Float32Array(position.count * 3)
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index), z = position.getZ(index)
    uvs[index * 2] = x / TERRAIN_TEXTURE_METERS
    uvs[index * 2 + 1] = z / TERRAIN_TEXTURE_METERS
    const tint = getTerrainTint(x, z)
    const landUse = getLandUseTint(x, z)
    const vegetation = getVegetationGroundTint(x, z)
    const slope = getTerrainSlopeTint(x, z, normals.getY(index))
    colors[index * 3] = tint[0] * landUse[0] * vegetation[0] * slope[0]
    colors[index * 3 + 1] = tint[1] * landUse[1] * vegetation[1] * slope[1]
    colors[index * 3 + 2] = tint[2] * landUse[2] * vegetation[2] * slope[2]
    if ((index + 1) % 256 === 0) yield
  }
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  let distant: BufferGeometry | null = null
  if (cellStarts) distant = yield* (budget
    ? createBudgetTerrainGeometrySteps(geometry, cellsX, cellsZ, cellStarts, roadDistances)
    : createDistantTerrainGeometrySteps(geometry, cellsX, cellsZ, cellStarts, roadDistances))
  let canopySurface: BufferGeometry | null = null
  let collisionSurface: BufferGeometry | null = null
  if (cellStarts && budget) {
    canopySurface = yield* createBudgetTerrainGeometrySteps(geometry, cellsX, cellsZ, cellStarts, roadDistances, 'canopy')
    collisionSurface = yield* createBudgetTerrainGeometrySteps(geometry, cellsX, cellsZ, cellStarts, roadDistances, 'collision')
  }
  return { terrain: geometry, drainage: drainageGeometry, distant, canopySurface, collisionSurface }
}

export const createTerrainGeometry = (points: readonly RoadPoint[], includeDistant = false, budget = false) => {
  return finishIncrementalBuild(createTerrainGeometrySteps(points, includeDistant, budget))
}

export const createTerrainGeometryInSlices = async (
  points: readonly RoadPoint[], includeDistant = false, budget = false,
  options: { maxSliceMs?: number; signal?: AbortSignal; onSliceComplete?: (durationMs: number) => void;
    onStepComplete?: (durationMs: number, stepIndex: number) => void } = {},
): Promise<TerrainGeometryResult> => {
  return runIncrementalBuild(createTerrainGeometrySteps(points, includeDistant, budget), options)
}
