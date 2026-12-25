import { BufferGeometry, Float32BufferAttribute } from 'three'
import { AERIAL_ROAD_CHEVRON_SECTIONS } from './aerialRoadMarkingsData'
import { getRoadWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getObservedRoadCenterOffset } from './observedRoadCenters'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { routeWindowContainsRange } from './routeStreaming'
import type { RoadPoint } from './route'

// オルソ画像上の横位置を、モデルの舗装面内に収める。
export const getAerialChevronPath = (station: number, shift: number, side: number, direction: number) => {
  const half = getRoadWidthAtDistance(station) / 2
  // 画像の横位置は元の中心線が基準。描画中心線の補正分を差し引く。
  shift -= getObservedRoadCenterOffset(station)
  const inner = Math.max(0.34, Math.min(0.8, side * shift + 0.1)) * side
  // 線の半幅0.17mと路端白線の幅を考慮し、路端白線の内側に収める。
  const outer = Math.min(half - 0.43, Math.max(2.2, side * shift + 3.25)) * side
  return [[station, inner], [station + direction * 1.15, (inner + outer) / 2], [station, outer]] as const
}

export const createAerialRoadChevronGeometry = (points: readonly RoadPoint[]) => {
  const positions: number[] = [], indices: number[] = []
  const vertex = (station: number, offset: number) => {
    const p = getRoadRenderPointAtDistance(station, points)
    const n = getRoadCorridorNormalAtDistance(points, station)
    positions.push(p.x + n.x * offset,
      p.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(offset, station) + 0.045,
      p.z + n.z * offset)
  }
  for (const { side, direction, marks } of AERIAL_ROAD_CHEVRON_SECTIONS) for (const [station, shift] of marks) {
    const end = station + direction * 1.15
    if (!routeWindowContainsRange(points, Math.min(station, end), Math.max(station, end), 2)) continue
    const path = getAerialChevronPath(station, shift, side, direction)
    for (let i = 1; i < path.length; i++) {
      const [a, u] = path[i - 1], [b, v] = path[i]
      const length = Math.hypot(b - a, v - u)
      const ds = -(v - u) / length * 0.17, du = (b - a) / length * 0.17
      const first = positions.length / 3
      vertex(a + ds, u + du); vertex(b + ds, v + du)
      vertex(a - ds, u - du); vertex(b - ds, v - du)
      indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
