import { BufferGeometry, Float32BufferAttribute } from 'three'
import { ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadCorridorNormal } from './roadGeometry'
import { getWhiteCenterLineOffset, getWhiteCenterLineProgress, WHITE_CENTERLINE_SECTIONS } from './roadMeshSampling'
import { ROAD_PAINT_PERIOD_METERS } from './roadPaint'
import type { RoadPoint } from './route'

const PAVEMENT_MARKING_THICKNESS_METERS = 0.001

export const createWhiteCenterLineGeometry = (points: readonly RoadPoint[], samples: readonly number[]) => {
  const geometry = new BufferGeometry()
  const vertices: number[] = [], indices: number[] = [], uvs: number[] = []
  const verticalOffset = ROAD_SURFACE_Y_OFFSET_METERS + PAVEMENT_MARKING_THICKNESS_METERS
  for (let index = 0; index < samples.length - 1; index += 1) {
    const start = points[samples[index]], end = points[samples[index + 1]]
    const midpointDistance = (start.distanceMeters + end.distanceMeters) / 2
    const section = WHITE_CENTERLINE_SECTIONS.find(s => midpointDistance >= s.fromDistanceMeters
      && midpointDistance < s.toDistanceMeters)
    if (!section || getWhiteCenterLineProgress(midpointDistance, section) >= section.dashLengthMeters) continue
    const offsets = [getWhiteCenterLineOffset(start.distanceMeters, section), getWhiteCenterLineOffset(end.distanceMeters, section)]
    const half = section.widthMeters / 2
    // 路面の中央頂部をまたぐ白線は、頂部にも頂点を置く。
    const splitAtCrown = offsets.some(offset => Math.abs(offset) < half)
    for (let edge = 0; edge < (splitAtCrown ? 2 : 1); edge += 1) {
      const first = vertices.length / 3
      for (const [endpoint, i] of [samples[index], samples[index + 1]].entries()) {
        const point = points[i], normal = getRoadCorridorNormal(points, i)
        const offset = offsets[endpoint]
        const edges = splitAtCrown
          ? [offset + half, Math.max(offset - half, Math.min(0, offset + half)), offset - half]
          : [offset + half, offset - half]
        for (const lateral of [edges[edge], edges[edge + 1]]) {
          vertices.push(point.x + normal.x * lateral,
            point.y + verticalOffset + getRoadCrossfallHeight(lateral, point.distanceMeters),
            point.z + normal.z * lateral)
          uvs.push((offset + half - lateral) / (2 * half), point.distanceMeters / ROAD_PAINT_PERIOD_METERS + 0.23)
        }
      }
      indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3)
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
