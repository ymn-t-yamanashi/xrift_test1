import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadCrossfallHeight, getRoadCrossfallSlope } from './roadCrossfall'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import type { RoadPoint } from './route'

export const LEAF_LITTER_SECTIONS = [
  { fromMeters: 1180, toMeters: 1220 },
  { fromMeters: 3160, toMeters: 3250 },
] as const

// 舗装端に落ちた葉の小さな折れと葉柄を共有メッシュで表す。
export const createFallenLeafGeometry = () => {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const rows = [
    [-0.052, 0.002], [-0.030, 0.018], [0.000, 0.027],
    [0.029, 0.019], [0.052, 0.001],
  ]
  rows.forEach(([z, width], row) => {
    const ridge = Math.sin(row / (rows.length - 1) * Math.PI) * 0.007 + 0.002
    const shift = Math.sin(row * 1.3) * 0.003
    positions.push(shift - width, 0.001, z, shift, ridge, z, shift + width * 0.87, 0.001, z)
    colors.push(0.78, 0.72, 0.57, 0.98, 0.91, 0.74, 0.86, 0.78, 0.62)
    if (row > 0) {
      const a = (row - 1) * 3, b = row * 3
      indices.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2)
    }
  })
  const stem = positions.length / 3
  positions.push(-0.0015, 0.001, -0.052, 0.0015, 0.001, -0.052,
    0.002, 0.001, -0.071, 0.0005, 0.001, -0.071)
  for (let i = 0; i < 4; i += 1) colors.push(0.62, 0.53, 0.37)
  indices.push(stem, stem + 1, stem + 2, stem, stem + 2, stem + 3)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export const createRoadLeafLitter = (points: readonly RoadPoint[]) => {
  const leaves: Array<{
    position: [number, number, number]; distanceMeters: number; side: number
    insetMeters: number; heading: number; grade: number; crossGrade: number; yaw: number; scale: number; color: string
  }> = []
  const palette = ['#9b713b', '#87603a', '#b68a4e', '#785736', '#987b42', '#76804a']
  let state = 412719
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (const section of LEAF_LITTER_SECTIONS) {
    for (const side of [-1, 1]) {
      // 間隔と枚数を変えた小さな集まり。舗装の外縁に限定する。
      let center = section.fromMeters + 1 + random() * 3
      while (center < section.toMeters - 1) {
        const count = 4 + Math.floor(random() * 8)
        for (let i = 0; i < count; i += 1) {
          const distanceMeters = center + (random() - 0.5) * 1.5
          const insetMeters = 0.16 + random() * 0.25
          const point = getRoadRenderPointAtDistance(distanceMeters, points)
          const before = getRoadRenderPointAtDistance(distanceMeters - 0.25, points)
          const after = getRoadRenderPointAtDistance(distanceMeters + 0.25, points)
          const offset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 - insetMeters
          leaves.push({
            position: [
              point.x - Math.cos(point.heading) * offset * side,
              point.y + getRoadCrossfallHeight(offset * side, distanceMeters) + 0.023,
              point.z + Math.sin(point.heading) * offset * side,
            ],
            distanceMeters, side, insetMeters, heading: point.heading,
            grade: (after.y - before.y) / 0.5,
            crossGrade: getRoadCrossfallSlope(offset * side, distanceMeters),
            yaw: random() * Math.PI * 2,
            scale: 0.65 + random() * 0.65,
            color: palette[Math.floor(random() * palette.length)],
          })
        }
        center += 4 + random() * 5
      }
    }
  }
  return leaves
}
