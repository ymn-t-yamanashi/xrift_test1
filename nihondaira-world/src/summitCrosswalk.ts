import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { RoadPoint } from './route'
import { getSummitRoadGroundHeight } from './summitRoadSurface'
import { SUMMIT_CROSSWALK_TRIANGLES } from './summitCrosswalkData'

// 県オルソから読んだ白線を、舗装の高さに合わせる。
export const createSummitCrosswalkGeometry = (points: readonly RoadPoint[]) => {
  const vertices: number[] = []
  for (const stripe of SUMMIT_CROSSWALK_TRIANGLES) {
    for (const triangle of stripe) for (const [x, z] of triangle) {
      vertices.push(x, getSummitRoadGroundHeight(points, x, z) + 0.05, z)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.computeVertexNormals()
  return geometry
}
