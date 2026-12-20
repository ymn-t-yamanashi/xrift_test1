import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadWidthAtDistance } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import type { RoadPoint } from './route'

// てあとろん案内付近の白い導流線。駅程・寸法はStreet Viewの目視推定。
export const THEATRON_JUNCTION_OUTLINES = [
  [
    [1187, 0.24], [1205, 0.24], [1210, 0.62],
    [1206, 1.45], [1195, 0.92], [1187, 0.24],
  ],
  [[1198, -1.55], [1202, -1.55], [1202, -2.7], [1198, -1.55]],
  [[1208, 1.65], [1212, 1.65], [1212, 2.7], [1208, 1.65]],
] as const

export const JUNCTION_OUTLINE_WIDTH_METERS = 0.10
export const JUNCTION_OUTLINE_HEIGHT_METERS = 0.032

export const createTheatronJunctionOutlineGeometry = (points: readonly RoadPoint[]) => {
  const vertices: number[] = []
  const indices: number[] = []
  const appendPosition = (distance: number, offset: number) => {
    const point = getRoadRenderPointAtDistance(distance, points)
    vertices.push(
      point.x - Math.cos(point.heading) * offset,
      point.y + getRoadCrossfallHeight(offset, distance) + JUNCTION_OUTLINE_HEIGHT_METERS,
      point.z + Math.sin(point.heading) * offset,
    )
  }

  for (const outline of THEATRON_JUNCTION_OUTLINES) {
    for (let edge = 0; edge < outline.length - 1; edge += 1) {
      const [startDistance, startOffset] = outline[edge]
      const [endDistance, endOffset] = outline[edge + 1]
      const along = endDistance - startDistance
      const across = endOffset - startOffset
      const length = Math.hypot(along, across)
      const halfWidth = JUNCTION_OUTLINE_WIDTH_METERS / 2
      const deltaDistance = -across / length * halfWidth
      const deltaOffset = along / length * halfWidth
      const steps = Math.max(1, Math.ceil(length / 0.5))
      for (let step = 0; step < steps; step += 1) {
        const first = step / steps
        const next = (step + 1) / steps
        const d0 = startDistance + along * first, d1 = startDistance + along * next
        const o0 = startOffset + across * first, o1 = startOffset + across * next
        // 各線を細分化して道路の勾配と曲線に沿わせる。
        if (Math.abs(o0) + halfWidth > getRoadWidthAtDistance(d0) / 2) {
          throw new RangeError('導流線が車道の外に出ています')
        }
        const base = vertices.length / 3
        appendPosition(d0 + deltaDistance, o0 + deltaOffset)
        appendPosition(d0 - deltaDistance, o0 - deltaOffset)
        appendPosition(d1 + deltaDistance, o1 + deltaOffset)
        appendPosition(d1 - deltaDistance, o1 - deltaOffset)
        indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
      }
    }
    // 角の隙間を同じ線幅の円で埋める。
    for (const [distance, offset] of outline.slice(0, -1)) {
      const base = vertices.length / 3
      appendPosition(distance, offset)
      for (let index = 0; index < 12; index += 1) {
        const angle = index * Math.PI * 2 / 12
        appendPosition(distance + Math.cos(angle) * JUNCTION_OUTLINE_WIDTH_METERS / 2,
          offset + Math.sin(angle) * JUNCTION_OUTLINE_WIDTH_METERS / 2)
        indices.push(base, base + 1 + index, base + 1 + (index + 1) % 12)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
