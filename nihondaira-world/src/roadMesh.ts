import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance, ORANGE_CENTER_LINE_WIDTH_METERS, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadCorridorNormal } from './roadGeometry'
import { getObservedOrangeCenterlineOffset } from './observedOrangeCenterline'
import { hasOrangeCenterLineAt } from './roadMeshSampling'
import { getRoadWeatheringTint } from './roadSurface'
import { SUMMIT_ROAD_FROM, SUMMIT_ROAD_TO } from './summitRoadRange'
import { appendSummitRoadSurface } from './summitRoadSurface'
import type { RoadPoint } from './route'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

export { ORANGE_CENTER_LINE_WIDTH_METERS, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'

const appendRoadQuadIndices = (indices: number[], leftCurrent: number, leftNext: number, rightCurrent: number, rightNext: number) => {
  if (leftCurrent !== rightCurrent) indices.push(leftCurrent, leftNext, rightCurrent)
  if (leftNext !== rightNext) indices.push(rightCurrent, leftNext, rightNext)
}

export function* createRoadGeometrySteps(points: readonly RoadPoint[], samples = points.map((_, index) => index)) {
  const vertices: number[] = [], uvs: number[] = [], colors: number[] = []
  const asphaltIndices: number[] = [], orangeCenterLineIndices: number[] = []
  const hasSummitSurface = [SUMMIT_ROAD_FROM, SUMMIT_ROAD_TO].every(distance =>
    samples.some(i => Math.abs(points[i].distanceMeters - distance) < 1e-7))

  const rows: number[][] = []
  for (let sampleIndex = 0; sampleIndex < samples.length; sampleIndex++) {
    const pointIndex = samples[sampleIndex]
    const point = points[pointIndex]
    const normal = getRoadCorridorNormal(points, pointIndex)
    const halfWidth = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
    const lineHalfWidth = ORANGE_CENTER_LINE_WIDTH_METERS / 2
    const shift = getObservedOrangeCenterlineOffset(point.distanceMeters)
    const upper = shift + lineHalfWidth, lower = shift - lineHalfWidth
    // 塗装が中心の頂部を横切っても路面の横断勾配を保つ。
    const offsets = [halfWidth, Math.max(0, upper), upper, Math.max(lower, Math.min(0, upper)),
      lower, Math.min(0, lower), -halfWidth]
    const row: number[] = []
    for (const [column, lateralOffset] of offsets.entries()) {
      if (column > 0 && Math.abs(lateralOffset - offsets[column - 1]) < 1e-10) {
        row.push(row[column - 1])
        continue
      }
      row.push(vertices.length / 3)
      vertices.push(point.x + normal.x * lateralOffset,
        point.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(lateralOffset, point.distanceMeters),
        point.z + normal.z * lateralOffset)
      const paintShift = lateralOffset >= lower - 1e-10 && lateralOffset <= upper + 1e-10 ? shift : 0
      const u = 0.5 - (lateralOffset - paintShift) / (2 * halfWidth)
      colors.push(...getRoadWeatheringTint(point.distanceMeters, u))
      uvs.push(u, point.distanceMeters / 12)
    }
    rows.push(row)
    if ((sampleIndex + 1) % 16 === 0) yield
  }

  for (let index = 0; index < samples.length - 1; index += 1) {
    const current = rows[index], next = rows[index + 1]
    const midpoint = (points[samples[index]].distanceMeters + points[samples[index + 1]].distanceMeters) / 2
    if (hasSummitSurface && midpoint > SUMMIT_ROAD_FROM && midpoint < SUMMIT_ROAD_TO) continue
    for (let column = 0; column < 6; column++) {
      const isPaint = column === 2 || column === 3
      const target = isPaint && hasOrangeCenterLineAt(midpoint) ? orangeCenterLineIndices : asphaltIndices
      appendRoadQuadIndices(target, current[column], next[column], current[column + 1], next[column + 1])
    }
    if ((index + 1) % 32 === 0) yield
  }
  if (hasSummitSurface) {
    appendSummitRoadSurface(points, ROAD_SURFACE_Y_OFFSET_METERS, vertices, uvs, colors, asphaltIndices, orangeCenterLineIndices)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex([...asphaltIndices, ...orangeCenterLineIndices])
  geometry.addGroup(0, asphaltIndices.length, 0)
  if (orangeCenterLineIndices.length > 0) geometry.addGroup(asphaltIndices.length, orangeCenterLineIndices.length, 1)
  geometry.computeVertexNormals()
  return geometry
}

export const createRoadGeometry = (points: readonly RoadPoint[], samples = points.map((_, index) => index)) =>
  finishIncrementalBuild(createRoadGeometrySteps(points, samples))

export const createRoadGeometryInSlices = (points: readonly RoadPoint[], samples = points.map((_, index) => index),
  options: { maxSliceMs?: number; signal?: AbortSignal; onSliceComplete?: (durationMs: number) => void;
    onStepComplete?: (durationMs: number, stepIndex: number) => void } = {}) =>
  runIncrementalBuild(createRoadGeometrySteps(points, samples), options)
