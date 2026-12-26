import type { BufferGeometry } from 'three'
import type { createSummitParkingSurface } from './summitParkingSurface'
import { copyFloat32Steps, copyUint32Steps, finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

export type CollisionMesh = [Float32Array, Uint32Array]
export type SummitTerrainCollisionSplit = { outside: CollisionMesh; patch: CollisionMesh }

// 駐車場周辺の地形を道路と同じ衝突面へまとめ、接地センサーの重複終了を防ぐ。
function* splitSummitTerrainCollisionSteps(
  terrain: BufferGeometry, parking: ReturnType<typeof createSummitParkingSurface>, margin = 12,
): Generator<void, SummitTerrainCollisionSplit, undefined> {
  const position = terrain.getAttribute('position'), index = terrain.getIndex()!
  const p = parking.surface.getAttribute('position'), { centerX, centerZ, heading } = parking.layout
  const cos = Math.cos(heading), sin = Math.sin(heading)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < p.count; i++) {
    const x = centerX + p.getX(i) * cos + p.getZ(i) * sin
    const z = centerZ - p.getX(i) * sin + p.getZ(i) * cos
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z)
  }
  minX -= margin; maxX += margin; minZ -= margin; maxZ += margin
  const outside: number[] = [], outsidePositions: number[] = [], patchIndices: number[] = [], patchPositions: number[] = []
  const outsideVertices = new Map<number, number>()
  const vertices = new Map<number, number>()
  const outsideVertex = (i: number) => {
    let n = outsideVertices.get(i)
    if (n === undefined) {
      n = outsidePositions.length / 3
      outsideVertices.set(i, n)
      outsidePositions.push(position.getX(i), position.getY(i), position.getZ(i))
    }
    return n
  }
  const patchVertex = (i: number) => {
    let n = vertices.get(i)
    if (n === undefined) {
      n = patchPositions.length / 3
      vertices.set(i, n)
      patchPositions.push(position.getX(i), position.getY(i), position.getZ(i))
    }
    return n
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    const ax = position.getX(a), bx = position.getX(b), cx = position.getX(c)
    const az = position.getZ(a), bz = position.getZ(b), cz = position.getZ(c)
    if (Math.max(ax, bx, cx) >= minX && Math.min(ax, bx, cx) <= maxX
      && Math.max(az, bz, cz) >= minZ && Math.min(az, bz, cz) <= maxZ) {
      patchIndices.push(patchVertex(a), patchVertex(b), patchVertex(c))
    } else outside.push(outsideVertex(a), outsideVertex(b), outsideVertex(c))
    if ((i / 3 + 1) % 128 === 0) yield
  }
  const outsidePositionBuffer = yield* copyFloat32Steps(outsidePositions)
  const outsideIndexBuffer = yield* copyUint32Steps(outside)
  const patchPositionBuffer = yield* copyFloat32Steps(patchPositions)
  const patchIndexBuffer = yield* copyUint32Steps(patchIndices)
  return {
    outside: [outsidePositionBuffer, outsideIndexBuffer],
    patch: [patchPositionBuffer, patchIndexBuffer],
  }
}

export const splitSummitTerrainCollision = (
  terrain: BufferGeometry, parking: ReturnType<typeof createSummitParkingSurface>, margin = 12,
) => finishIncrementalBuild(splitSummitTerrainCollisionSteps(terrain, parking, margin))

export const splitSummitTerrainCollisionInSlices = (
  terrain: BufferGeometry, parking: ReturnType<typeof createSummitParkingSurface>, margin = 12,
  options: { maxSliceMs?: number; signal?: AbortSignal; onSliceComplete?: (durationMs: number) => void } = {},
) => runIncrementalBuild(splitSummitTerrainCollisionSteps(terrain, parking, margin), options)

// 道路と駐車場を同じ衝突形状にして、入口で接地判定が途切れるのを防ぐ。
export function* createRoadParkingCollisionSteps(
  road: BufferGeometry, parking: ReturnType<typeof createSummitParkingSurface>, terrainPatch?: CollisionMesh,
): Generator<void, CollisionMesh, undefined> {
  const roadPositions = road.getAttribute('position'), roadIndices = road.getIndex()!
  const parkingPositions = parking.surface.getAttribute('position'), parkingIndices = parking.surface.getIndex()!
  const terrainOffset = roadPositions.count + parkingPositions.count
  const positions = new Float32Array(terrainOffset * 3 + (terrainPatch?.[0].length ?? 0))
  const indices = new Uint32Array(roadIndices.count + parkingIndices.count + (terrainPatch?.[1].length ?? 0))
  for (let i = 0; i < roadPositions.count; i++) {
    positions[i * 3] = roadPositions.getX(i)
    positions[i * 3 + 1] = roadPositions.getY(i)
    positions[i * 3 + 2] = roadPositions.getZ(i)
    if ((i + 1) % 1024 === 0) yield
  }
  const { centerX, centerY, centerZ, heading } = parking.layout
  const cos = Math.cos(heading), sin = Math.sin(heading)
  for (let i = 0; i < parkingPositions.count; i++) {
    const x = parkingPositions.getX(i), z = parkingPositions.getZ(i), offset = (roadPositions.count + i) * 3
    positions[offset] = centerX + x * cos + z * sin
    positions[offset + 1] = centerY + parkingPositions.getY(i)
    positions[offset + 2] = centerZ - x * sin + z * cos
    if ((i + 1) % 1024 === 0) yield
  }
  for (let i = 0; i < roadIndices.count; i++) {
    indices[i] = roadIndices.getX(i)
    if ((i + 1) % 4096 === 0) yield
  }
  for (let i = 0; i < parkingIndices.count; i++) {
    indices[roadIndices.count + i] = roadPositions.count + parkingIndices.getX(i)
    if ((i + 1) % 4096 === 0) yield
  }
  if (terrainPatch) {
    positions.set(terrainPatch[0], terrainOffset * 3)
    for (let i = 0; i < terrainPatch[1].length; i++) {
      indices[roadIndices.count + parkingIndices.count + i] = terrainOffset + terrainPatch[1][i]
      if ((i + 1) % 4096 === 0) yield
    }
  }
  return [positions, indices]
}

export const createRoadParkingCollision = (
  road: BufferGeometry, parking: ReturnType<typeof createSummitParkingSurface>, terrainPatch?: CollisionMesh,
) => finishIncrementalBuild(createRoadParkingCollisionSteps(road, parking, terrainPatch))

export const createRoadParkingCollisionInSlices = (
  road: BufferGeometry, parking: ReturnType<typeof createSummitParkingSurface>, terrainPatch?: CollisionMesh,
  options: { maxSliceMs?: number; signal?: AbortSignal; onSliceComplete?: (durationMs: number) => void;
    onStepComplete?: (durationMs: number, stepIndex: number) => void } = {},
) => runIncrementalBuild(createRoadParkingCollisionSteps(road, parking, terrainPatch), options)
