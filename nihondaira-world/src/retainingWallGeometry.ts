import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import { OBSERVED_CURVE_FIXTURE, OBSERVED_DRAINAGE_CHANNEL } from './roadFixtures'
import type { RoadPoint } from './route'

// 実景を参考にした擁壁の各ブロックを、重ならない区間として生成する。
export const getRetainingWallCourses = () => {
  const wall = OBSERVED_CURVE_FIXTURE
  return Array.from({ length: wall.retainingWallCourseCount }, (_, course) => {
    const result: Array<{ from: number; to: number; course: number; shade: number }> = []
    const spacing = wall.retainingWallBlockSpacingMeters
    let from: number = wall.fromDistanceMeters
    let index = 0
    while (from < wall.toDistanceMeters - 1e-8) {
      const to = Math.min(wall.toDistanceMeters, from + (index === 0 && course % 2 ? spacing / 2 : spacing))
      result.push({ from, to, course, shade: 0.96 + ((index * 13 + course * 7) % 9) * 0.01 })
      from = to
      index++
    }
    return result
  }).flat()
}

export const createRetainingWallGeometry = (points: readonly RoadPoint[]) => {
  const wall = OBSERVED_CURVE_FIXTURE
  const offset = getRoadSurfaceWidthAtDistance(wall.fromDistanceMeters) / 2 + OBSERVED_DRAINAGE_CHANNEL.widthMeters + 0.25
  const at = (station: number, lateral: number, height: number) => {
    const p = getRoadRenderPointAtDistance(station, points)
    return [p.x - Math.cos(p.heading) * lateral * wall.side, p.y + height,
      p.z + Math.sin(p.heading) * lateral * wall.side] as const
  }
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = []
  const quad = (a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], shade: number) => {
    const i = positions.length / 3
    for (const p of [a, b, c, d]) { positions.push(...p); colors.push(shade, shade, shade) }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1)
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  const triangle = (a: readonly number[], b: readonly number[], c: readonly number[], shade: number) => {
    const i = positions.length / 3
    for (const p of [a, b, c]) { positions.push(...p); colors.push(shade, shade, shade) }
    uvs.push(0, 0, 1, 0, 0.5, 1)
    indices.push(i, i + 1, i + 2)
  }
  const joint = 0.012, bevel = 0.012
  for (const block of getRetainingWallCourses()) {
    const start = block.from + joint / 2, end = block.to - joint / 2
    if (end <= start) continue
    const bottom = -0.15 + block.course * wall.retainingWallCourseHeightMeters
    const top = bottom + wall.retainingWallCourseHeightMeters - joint
    const front = offset - 0.22, back = offset + 0.22
    const profile = [[front, bottom + bevel], [front, top - bevel], [front + bevel, top],
      [back, top], [back, bottom], [front + bevel, bottom]]
    const a = profile.map(([lateral, y]) => at(start, lateral, y))
    const b = profile.map(([lateral, y]) => at(end, lateral, y))
    for (let j = 0; j < profile.length; j++) {
      const next = (j + 1) % profile.length
      quad(a[j], b[j], b[next], a[next], block.shade)
    }
    // 端面を閉じ、斜面側から見ても隙間が抜けないようにする。
    for (let j = 1; j < profile.length - 1; j++) {
      triangle(a[0], a[j], a[j + 1], block.shade)
      triangle(b[0], b[j + 1], b[j], block.shade)
    }
  }
  const blocks = new BufferGeometry()
  blocks.setAttribute('position', new Float32BufferAttribute(positions, 3))
  blocks.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  blocks.setAttribute('color', new Float32BufferAttribute(colors, 3))
  blocks.setIndex(indices)
  blocks.computeVertexNormals()

  const backingPositions: number[] = [], backingIndices: number[] = []
  const count = Math.ceil((wall.toDistanceMeters - wall.fromDistanceMeters) / 0.5)
  for (let i = 0; i <= count; i++) {
    const s = wall.fromDistanceMeters + (wall.toDistanceMeters - wall.fromDistanceMeters) * i / count
    for (const y of [-0.15, -0.15 + wall.retainingWallCourseCount * wall.retainingWallCourseHeightMeters])
      backingPositions.push(...at(s, offset - 0.22 + 0.04, y))
    if (i) { const a = (i - 1) * 2; backingIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
  }
  const backing = new BufferGeometry()
  backing.setAttribute('position', new Float32BufferAttribute(backingPositions, 3))
  backing.setIndex(backingIndices)
  backing.computeVertexNormals()
  return { blocks, backing }
}
