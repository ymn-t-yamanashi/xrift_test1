import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance, ORANGE_CENTER_LINE_WIDTH_METERS, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadCorridorNormal } from './roadGeometry'
import { hasOrangeCenterLineAt } from './roadMeshSampling'
import { getRoadWeatheringTint } from './roadSurface'
import { SUMMIT_ROAD_FROM, SUMMIT_ROAD_TO } from './summitRoadRange'
import { appendSummitRoadSurface } from './summitRoadSurface'
import type { RoadPoint } from './route'

export { ORANGE_CENTER_LINE_WIDTH_METERS, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'

const appendRoadQuadIndices = (indices: number[], leftCurrent: number, leftNext: number, rightCurrent: number, rightNext: number) => {
  indices.push(leftCurrent, leftNext, rightCurrent, rightCurrent, leftNext, rightNext)
}

export const createRoadGeometry = (points: readonly RoadPoint[], samples = points.map((_, index) => index)) => {
  const vertices: number[] = [], uvs: number[] = [], colors: number[] = []
  const asphaltIndices: number[] = [], orangeCenterLineIndices: number[] = []
  const hasSummitSurface = [SUMMIT_ROAD_FROM, SUMMIT_ROAD_TO].every(distance =>
    samples.some(i => Math.abs(points[i].distanceMeters - distance) < 1e-7))

  samples.forEach((pointIndex) => {
    const point = points[pointIndex]
    const normal = getRoadCorridorNormal(points, pointIndex)
    const halfWidth = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
    const lineHalfWidth = ORANGE_CENTER_LINE_WIDTH_METERS / 2
    for (const lateralOffset of [halfWidth, lineHalfWidth, 0, -lineHalfWidth, -halfWidth]) {
      vertices.push(point.x + normal.x * lateralOffset,
        point.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(lateralOffset, point.distanceMeters),
        point.z + normal.z * lateralOffset)
      const u = 0.5 - lateralOffset / (2 * halfWidth)
      colors.push(...getRoadWeatheringTint(point.distanceMeters, u))
      uvs.push(u, point.distanceMeters / 12)
    }
  })

  for (let index = 0; index < samples.length - 1; index += 1) {
    const current = index * 5, next = current + 5
    const midpoint = (points[samples[index]].distanceMeters + points[samples[index + 1]].distanceMeters) / 2
    if (hasSummitSurface && midpoint > SUMMIT_ROAD_FROM && midpoint < SUMMIT_ROAD_TO) continue
    appendRoadQuadIndices(asphaltIndices, current, next, current + 1, next + 1)
    const center = hasOrangeCenterLineAt(midpoint) ? orangeCenterLineIndices : asphaltIndices
    appendRoadQuadIndices(center, current + 1, next + 1, current + 2, next + 2)
    appendRoadQuadIndices(center, current + 2, next + 2, current + 3, next + 3)
    appendRoadQuadIndices(asphaltIndices, current + 3, next + 3, current + 4, next + 4)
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
