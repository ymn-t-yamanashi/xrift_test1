import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { OBSERVED_CURVE_FIXTURE, OBSERVED_DRAINAGE_CHANNEL, OBSERVED_LOW_RETAINING_WALLS } from './roadFixtures'
import type { RoadPoint } from './route'
import { RETAINING_WALL_TEXTURE_METERS } from './retainingWallSurface'

export interface RetainingWallSpec {
  fromDistanceMeters: number
  toDistanceMeters: number
  side: number
  courseCount: number
  courseHeightMeters: number
  blockSpacingMeters: number
  centerOffsetFromRoadEdgeMeters: number
}

const main = OBSERVED_CURVE_FIXTURE
export const RETAINING_WALLS: readonly RetainingWallSpec[] = [
  {
    fromDistanceMeters: main.fromDistanceMeters, toDistanceMeters: main.toDistanceMeters, side: main.side,
    courseCount: main.retainingWallCourseCount, courseHeightMeters: main.retainingWallCourseHeightMeters,
    blockSpacingMeters: main.retainingWallBlockSpacingMeters,
    centerOffsetFromRoadEdgeMeters: OBSERVED_DRAINAGE_CHANNEL.widthMeters + 0.25,
  },
  ...OBSERVED_LOW_RETAINING_WALLS,
]

// 道路端と同じ横断方向を使い、短い線分の折れで壁面が跳ねないようにする。
export const getRetainingWallFrame = (points: readonly RoadPoint[], station: number) => {
  const normal = getRoadCorridorNormalAtDistance(points, station)
  return { point: getRoadRenderPointAtDistance(station, points), normal, heading: Math.atan2(normal.z, -normal.x) }
}

// 各段の目地をずらし、ブロックを重ならない区間として生成する。
export const getRetainingWallCourses = (wall: RetainingWallSpec = RETAINING_WALLS[0]) =>
  Array.from({ length: wall.courseCount }, (_, course) => {
    const result: Array<{ from: number; to: number; course: number; shade: number }> = []
    let from: number = wall.fromDistanceMeters
    let index = 0
    while (from < wall.toDistanceMeters - 1e-8) {
      const to = Math.min(wall.toDistanceMeters, from + (index === 0 && course % 2 ? wall.blockSpacingMeters / 2 : wall.blockSpacingMeters))
      result.push({ from, to, course, shade: 0.96 + ((index * 13 + course * 7) % 9) * 0.01 })
      from = to
      index++
    }
    return result
  }).flat()

export const createRetainingWallColliders = (points: readonly RoadPoint[], walls = RETAINING_WALLS) =>
  walls.flatMap((wall) => {
    const count = Math.ceil((wall.toDistanceMeters - wall.fromDistanceMeters) / 0.5)
    const center = (s: number) => {
      const { point: p, normal } = getRetainingWallFrame(points, s)
      const offset = getRoadSurfaceWidthAtDistance(s) / 2 + wall.centerOffsetFromRoadEdgeMeters
      return { x: p.x + normal.x * offset * wall.side, y: p.y, z: p.z + normal.z * offset * wall.side }
    }
    return Array.from({ length: count }, (_, i) => {
      const from = wall.fromDistanceMeters + (wall.toDistanceMeters - wall.fromDistanceMeters) * i / count
      const to = wall.fromDistanceMeters + (wall.toDistanceMeters - wall.fromDistanceMeters) * (i + 1) / count
      const a = center(from), b = center(to)
      const height = wall.courseCount * wall.courseHeightMeters
      return {
        position: [(a.x + b.x) / 2, (a.y + b.y) / 2 - 0.15 + height / 2, (a.z + b.z) / 2] as [number, number, number],
        yaw: Math.atan2(b.x - a.x, b.z - a.z),
        halfExtents: [0.23, height / 2 + Math.abs(b.y - a.y) / 2, Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.005] as [number, number, number],
        from, to,
      }
    })
  })

export const createRetainingWallGeometry = (points: readonly RoadPoint[], walls = RETAINING_WALLS) => {
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = []
  const backingPositions: number[] = [], backingIndices: number[] = []
  const joint = 0.012, bevel = 0.012
  for (const wall of walls) {
    const at = (station: number, lateral: number, height: number) => {
      const { point: p, normal } = getRetainingWallFrame(points, station)
      return [p.x + normal.x * lateral * wall.side, p.y + height,
        p.z + normal.z * lateral * wall.side] as const
    }
    const offsetAt = (station: number) => getRoadSurfaceWidthAtDistance(station) / 2 + wall.centerOffsetFromRoadEdgeMeters
    const face = (vertices: readonly (readonly number[])[], uv: readonly number[], shade: number) => {
      const i = positions.length / 3
      for (const p of vertices) { positions.push(...p); colors.push(shade, shade, shade) }
      uvs.push(...uv)
      for (let j = 1; j < vertices.length - 1; j++) {
        if (wall.side < 0) indices.push(i, i + j, i + j + 1)
        else indices.push(i, i + j + 1, i + j)
      }
    }
    const triangleUv = [0, 0, 1, 0, 0.5, 1]
    for (const block of getRetainingWallCourses(wall)) {
      const start = block.from + joint / 2, end = block.to - joint / 2
      if (end <= start) continue
      const bottom = -0.15 + block.course * wall.courseHeightMeters
      const top = bottom + wall.courseHeightMeters - joint
      const profile = (station: number) => {
        const front = offsetAt(station) - 0.22, back = offsetAt(station) + 0.22
        return [[front, bottom + bevel], [front, top - bevel], [front + bevel, top],
          [back, top], [back, bottom], [front + bevel, bottom]]
          .map(([lateral, y]) => at(station, lateral, y))
      }
      // 急カーブでは両端を直線で結ぶと壁面が道路側へ張り出すため、面を分割する。
      const divisions = Math.ceil((end - start) / 0.4)
      const a = profile(start), b = profile(end)
      let previous = a
      for (let segment = 1; segment <= divisions; segment++) {
        const t0 = (segment - 1) / divisions, t1 = segment / divisions
        const current = segment === divisions ? b : profile(start + (end - start) * t1)
        const u0 = (start + (end - start) * t0) / RETAINING_WALL_TEXTURE_METERS
        const u1 = (start + (end - start) * t1) / RETAINING_WALL_TEXTURE_METERS
        const wallHeight = wall.courseCount * wall.courseHeightMeters
        const v = [bottom + bevel, top - bevel, top, top, bottom, bottom]
          .map(y => (y + 0.15) / wallHeight)
        for (let j = 0; j < a.length; j++) {
          const next = (j + 1) % a.length
          // 天端と底面にも厚み方向のUVを持たせる。
          const v0 = v[j], v1 = j === 2 ? Math.max(0, v[j] - 0.44 / wallHeight)
            : j === 4 ? Math.min(1, v[j] + 0.44 / wallHeight) : v[next]
          const uv = [u0, v0, u1, v0, u1, v1, u0, v1]
          face([previous[j], current[j], current[next], previous[next]], uv, block.shade)
        }
        previous = current
      }
      for (let j = 1; j < a.length - 1; j++) {
        face([a[0], a[j], a[j + 1]], triangleUv, block.shade)
        face([b[0], b[j + 1], b[j]], triangleUv, block.shade)
      }
    }
    // 目地の奥に連続面を設け、壁の隙間から地形が透けないようにする。
    const count = Math.ceil((wall.toDistanceMeters - wall.fromDistanceMeters) / 0.5)
    const base = backingPositions.length / 3
    for (let i = 0; i <= count; i++) {
      const s = wall.fromDistanceMeters + (wall.toDistanceMeters - wall.fromDistanceMeters) * i / count
      const front = offsetAt(s) - 0.22 + 0.04, back = offsetAt(s) + 0.22 - 0.025
      const bottom = -0.15, top = bottom + wall.courseCount * wall.courseHeightMeters - joint - 0.02
      for (const [lateral, y] of [[front, bottom], [front, top], [back, top], [back, bottom]])
        backingPositions.push(...at(s, lateral, y))
      if (i) {
        const a = base + (i - 1) * 4, b = a + 4
        for (let j = 0; j < 3; j++) {
          if (wall.side < 0) backingIndices.push(a + j, b + j, b + j + 1, a + j, b + j + 1, a + j + 1)
          else backingIndices.push(a + j, b + j + 1, b + j, a + j, a + j + 1, b + j + 1)
        }
      }
    }
  }
  const blocks = new BufferGeometry()
  blocks.setAttribute('position', new Float32BufferAttribute(positions, 3))
  blocks.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  blocks.setAttribute('color', new Float32BufferAttribute(colors, 3))
  blocks.setIndex(indices)
  blocks.computeVertexNormals()
  const backing = new BufferGeometry()
  backing.setAttribute('position', new Float32BufferAttribute(backingPositions, 3))
  backing.setIndex(backingIndices)
  backing.computeVertexNormals()
  return { blocks, backing }
}
