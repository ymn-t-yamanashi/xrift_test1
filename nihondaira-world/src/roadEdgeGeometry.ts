import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCorridorNormal } from './roadGeometry'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getSummitPaintHeight, isSummitRoadEdgeBoundary } from './summitRoadSurface'
import { SUMMIT_ROAD_FROM, SUMMIT_ROAD_TO } from './summitRoadRange'
import { ROAD_PAINT_PERIOD_METERS } from './roadPaint'
import { ROADSIDE_PARKING_ENTRANCE } from './roadFixtures'
import { isNearJunctionArea } from './plateauJunction'
import { PLATEAU_INTERSECTION_GAP, PLATEAU_INTERSECTION_RINGS } from './plateauIntersectionData'
import { UPPER_JUNCTION_GAP, UPPER_JUNCTION_RINGS } from './plateauUpperJunctionData'
import { getObservedRoadEdgeOffset } from './observedRoadEdgeOffsets'
import type { RoadPoint } from './route'

export const createRoadEdgeGeometry = (points: readonly RoadPoint[], samples: readonly number[]) => {
  const geometry = new BufferGeometry()
  const vertices: number[] = []
  const indices: number[] = []
  const uvs: number[] = []

  for (const side of [-1, 1]) {
    const sideStart = vertices.length / 3
    samples.forEach((pointIndex) => {
      const point = points[pointIndex]
      const miter = getRoadCorridorNormal(points, pointIndex)
      const offset = getRoadWidthAtDistance(point.distanceMeters) / 2 - 0.18
        + getObservedRoadEdgeOffset(point.distanceMeters, side)
      const centerX = point.x + miter.x * offset * side
      const centerZ = point.z + miter.z * offset * side
      const normalLength = Math.hypot(miter.x, miter.z) || 1
      const halfWidth = 0.08 / 2
      const edgeHeight = (direction: number) => {
        const x = centerX + direction * miter.x / normalLength * halfWidth
        const z = centerZ + direction * miter.z / normalLength * halfWidth
        const lateral = side * offset + direction * halfWidth / normalLength
        return getSummitPaintHeight(points, point.distanceMeters, x, z, point.y + getRoadCrossfallHeight(lateral, point.distanceMeters))
          + ROAD_SURFACE_Y_OFFSET_METERS + 0.004
      }
      vertices.push(
        centerX - miter.x / normalLength * halfWidth, edgeHeight(-1), centerZ - miter.z / normalLength * halfWidth,
        centerX + miter.x / normalLength * halfWidth, edgeHeight(1), centerZ + miter.z / normalLength * halfWidth,
      )
      const along = point.distanceMeters / ROAD_PAINT_PERIOD_METERS + (side < 0 ? 0.37 : 0)
      uvs.push(0, along, 1, along)
    })

    for (let index = 0; index < samples.length - 1; index += 1) {
      const current = sideStart + index * 2
      const next = current + 2
      const station = (points[samples[index]].distanceMeters + points[samples[index + 1]].distanceMeters) / 2
      if (side === ROADSIDE_PARKING_ENTRANCE.side && station >= ROADSIDE_PARKING_ENTRANCE.from
        && station <= ROADSIDE_PARKING_ENTRANCE.to) continue
      if (side === -1 && station >= PLATEAU_INTERSECTION_GAP.from && station <= PLATEAU_INTERSECTION_GAP.to) {
        const x = (vertices[current * 3] + vertices[(next + 1) * 3]) / 2
        const z = (vertices[current * 3 + 2] + vertices[(next + 1) * 3 + 2]) / 2
        if (isNearJunctionArea(x, z, 0, PLATEAU_INTERSECTION_RINGS)) continue
      }
      if (station >= UPPER_JUNCTION_GAP.from && station <= UPPER_JUNCTION_GAP.to) {
        const x = (vertices[current * 3] + vertices[(next + 1) * 3]) / 2
        const z = (vertices[current * 3 + 2] + vertices[(next + 1) * 3 + 2]) / 2
        if (isNearJunctionArea(x, z, 0, UPPER_JUNCTION_RINGS)) continue
      }
      if (station > SUMMIT_ROAD_FROM && station < SUMMIT_ROAD_TO) {
        const x = (vertices[current * 3] + vertices[(next + 1) * 3]) / 2
        const z = (vertices[current * 3 + 2] + vertices[(next + 1) * 3 + 2]) / 2
        if (!isSummitRoadEdgeBoundary(x, z)) continue
      }
      indices.push(current, next, current + 1, current + 1, next, next + 1)
    }
  }

  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

