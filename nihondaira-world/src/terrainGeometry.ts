import { BufferAttribute, BufferGeometry, Float32BufferAttribute } from 'three'
import { WORLD_CONFIG } from './constants'
import { getRouteSegmentIndex } from './routeSpatialIndex'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainCellTriangles, getTerrainPlacementGrid, type TerrainGridPoint } from './terrainPlacement'
import { getTerrainCutClearance, getTerrainCutFraction } from './terrainCut'
import { getTerrainSlopeTint, getTerrainTint } from './terrainTint'
import { TERRAIN_TEXTURE_METERS } from './terrainSurface'
import { getLandUseTint } from './landUseTint'
import { createDrainageGeometry } from './terrainShoulder'
import { appendTerrainShoulderSurface, getTerrainMeshVertexHeight } from './terrainShoulderSurface'
import { getVegetationGroundTint } from './vegetationGroundTint'
import type { RoadPoint } from './route'
import { createDistantTerrainGeometry } from './terrainSimplification'
import { createBudgetTerrainGeometry } from './terrainBudget'

export const createTerrainGeometry = (points: readonly RoadPoint[], includeDistant = false, budget = false) => {
  const routeSegmentIndex = getRouteSegmentIndex(points)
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
    }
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
    }
  }
  if (cellStarts) cellStarts[cellsX * cellsZ] = indices.length

  const channelIndices: number[] = []
  const channelUvs = new Map<number, [number, number]>()
  appendTerrainShoulderSurface(points, routeSegmentIndex, vertices, indices, channelIndices, channelUvs)
  const drainageGeometry = createDrainageGeometry(vertices, channelIndices, channelUvs)

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  // setAttribute() has copied the source values. Drop the large staging arrays before
  // allocating normals and the simplified terrain variants.
  vertices = []
  geometry.setIndex(indices)
  indices = []
  roadClearances = []
  clippedEdgeVertices = new Map()
  geometry.computeVertexNormals()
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
  }
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  const distant = cellStarts ? (budget ? createBudgetTerrainGeometry : createDistantTerrainGeometry)(geometry, cellsX, cellsZ, cellStarts, roadDistances) : null
  const canopySurface = cellStarts && budget ? createBudgetTerrainGeometry(geometry, cellsX, cellsZ, cellStarts, roadDistances, 'canopy') : null
  const collisionSurface = cellStarts && budget ? createBudgetTerrainGeometry(geometry, cellsX, cellsZ, cellStarts, roadDistances, 'collision') : null
  return { terrain: geometry, drainage: drainageGeometry, distant, canopySurface, collisionSurface }
}
