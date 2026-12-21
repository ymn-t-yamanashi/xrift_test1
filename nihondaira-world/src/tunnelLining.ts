import { BufferGeometry, Float32BufferAttribute } from 'three'
import { TUNNEL_ARCH_RISE, TUNNEL_ARCH_SPRING_HEIGHT, TUNNEL_INNER_HALF_WIDTH } from './tunnelTerrain'
import { TUNNEL_LINING_LENGTH_METERS, TUNNEL_LINING_PERIMETER_METERS } from './tunnelSurface'

interface TunnelFrame {
  point: { x: number; y: number; z: number }
  normal: { x: number; z: number }
}

export const TUNNEL_JOINT_HALF_WIDTH = 0.06
export const TUNNEL_JOINT_DEPTH = 0.018

// 打継ぎの位置に浅い溝を設け、アーチから側壁まで連続させる。
export const createTunnelLiningGeometry = (frameAt: (station: number) => TunnelFrame, start: number, end: number) => {
  const profile: Array<[number, number, number, number]> = [
    [-TUNNEL_INNER_HALF_WIDTH, 0, -1, 0],
  ]
  const archSegments = 24
  for (let i = 0; i <= archSegments; i++) {
    const angle = -Math.PI / 2 + Math.PI * i / archSegments
    profile.push([TUNNEL_INNER_HALF_WIDTH * Math.sin(angle),
      TUNNEL_ARCH_SPRING_HEIGHT + TUNNEL_ARCH_RISE * Math.cos(angle), Math.sin(angle), Math.cos(angle)])
  }
  profile.push([TUNNEL_INNER_HALF_WIDTH, 0, 1, 0])
  const perimeter = [0]
  for (let i = 1; i < profile.length; i++) {
    perimeter.push(perimeter[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]))
  }
  const rows = [{ station: start, depth: 0 }, { station: end, depth: 0 }]
  for (let s = start + 2; s < end; s += 2) {
    if (Math.abs((s - start) % TUNNEL_LINING_LENGTH_METERS) > 1e-7) rows.push({ station: s, depth: 0 })
  }
  for (let s = start + TUNNEL_LINING_LENGTH_METERS; s < end - TUNNEL_JOINT_HALF_WIDTH; s += TUNNEL_LINING_LENGTH_METERS) {
    for (const [offset, depth] of [[-TUNNEL_JOINT_HALF_WIDTH, 0], [-0.025, TUNNEL_JOINT_DEPTH],
      [0.025, TUNNEL_JOINT_DEPTH], [TUNNEL_JOINT_HALF_WIDTH, 0]]) rows.push({ station: s + offset, depth })
  }
  rows.sort((a, b) => a.station - b.station)
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = []
  for (const [row, { station, depth }] of rows.entries()) {
    const { point, normal } = frameAt(station)
    for (const [column, [lateral, height, outward, upward]] of profile.entries()) {
      const offset = lateral + outward * depth
      vertices.push(point.x + normal.x * offset, point.y + height + upward * depth, point.z + normal.z * offset)
      uvs.push((station - start) / TUNNEL_LINING_LENGTH_METERS, perimeter[column] / TUNNEL_LINING_PERIMETER_METERS)
      if (row > 0 && column > 0) {
        const d = row * profile.length + column, c = d - 1, b = d - profile.length, a = b - 1
        indices.push(a, c, b, b, c, d)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
