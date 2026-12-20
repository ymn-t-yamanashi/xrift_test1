import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadRenderPointAtDistance, ROAD_RENDER_POINTS } from './roadGeometry'
import type { RoadPoint } from './route'
import { ESTIMATED_HILLSIDES, getHillsideStrength } from './terrainHillside'

export const HILLSIDE_WALL = {
  fromMeters: ESTIMATED_HILLSIDES[1].fromMeters,
  toMeters: ESTIMATED_HILLSIDES[1].toMeters,
  side: 1,
  offsetFromRoadEdgeMeters: 0.95,
  thicknessMeters: 0.44,
  courseHeightMeters: 0.4,
  courseCount: 5,
  baseOffsetMeters: -0.15,
} as const

export const createHillsideWallParts = (points: readonly RoadPoint[] = ROAD_RENDER_POINTS) => {
  const wall = HILLSIDE_WALL
  const blocks: Array<{ position: [number, number, number]; yaw: number; scale: [number, number, number]; shade: number }> = []
  const colliders: Array<{ position: [number, number, number]; yaw: number; halfExtents: [number, number, number] }> = []
  const getPlacement = (distance: number, setback = 0) => {
    const frame = getRoadRenderPointAtDistance(distance, points)
    const offset = getRoadSurfaceWidthAtDistance(distance) / 2 + wall.offsetFromRoadEdgeMeters + setback
    return {
      x: frame.x - Math.cos(frame.heading) * offset * wall.side,
      y: frame.y + wall.baseOffsetMeters,
      z: frame.z + Math.sin(frame.heading) * offset * wall.side,
      yaw: frame.heading,
      strength: getHillsideStrength(distance, wall.side),
    }
  }
  for (let course = 0; course < wall.courseCount; course += 1) {
    let start: number = wall.fromMeters
    let index = 0
    while (start < wall.toMeters) {
      // 各段の目地をずらし、長さを少し変える。
      const length = index === 0 && course % 2 ? 0.9 : 1.65 + ((index * 17 + course * 7) % 9) * 0.09
      const end = Math.min(wall.toMeters, start + length)
      const frame = getPlacement((start + end) / 2, course * 0.045)
      if (frame.strength > 0.04 && end - start > 0.05) {
        const height = wall.courseHeightMeters * frame.strength
        blocks.push({
          position: [frame.x, frame.y + (course + 0.5) * height, frame.z],
          yaw: frame.yaw,
          scale: [1, frame.strength, (end - start) * 0.985 / 2],
          shade: 0.87 + ((index * 13 + course * 11) % 19) / 100,
        })
      }
      start = end
      index += 1
    }
  }
  for (let start = wall.fromMeters; start < wall.toMeters; start += 2) {
    const end = Math.min(wall.toMeters, start + 2)
    const frame = getPlacement((start + end) / 2, 0.09)
    const height = wall.courseHeightMeters * wall.courseCount * frame.strength
    if (height < 0.02) continue
    colliders.push({
      position: [frame.x, frame.y + height / 2, frame.z],
      yaw: frame.yaw,
      halfExtents: [wall.thicknessMeters / 2 + 0.09, height / 2, (end - start) / 2 + 0.04],
    })
  }
  return { blocks, colliders }
}

// 石の隙間を塞ぐ目地面。歩行衝突は石積み側の箱で扱う。
export const createHillsideWallBacking = (points: readonly RoadPoint[] = ROAD_RENDER_POINTS) => {
  const wall = HILLSIDE_WALL
  const positions: number[] = [], indices: number[] = []
  const steps = Math.ceil((wall.toMeters - wall.fromMeters) / 1)
  for (let i = 0; i <= steps; i += 1) {
    const distance = wall.fromMeters + (wall.toMeters - wall.fromMeters) * i / steps
    const frame = getRoadRenderPointAtDistance(distance, points)
    const strength = getHillsideStrength(distance, wall.side)
    const edge = getRoadSurfaceWidthAtDistance(distance) / 2
    const bottomOffset = edge + wall.offsetFromRoadEdgeMeters - wall.thicknessMeters / 2 + 0.055
    const topOffset = bottomOffset + 0.18 * strength
    const bottom = frame.y + wall.baseOffsetMeters
    const top = bottom + wall.courseHeightMeters * wall.courseCount * strength
    for (const [offset, y] of [[bottomOffset, bottom], [topOffset, top], [topOffset + 0.32, top]]) {
      positions.push(frame.x - Math.cos(frame.heading) * offset * wall.side, y,
        frame.z + Math.sin(frame.heading) * offset * wall.side)
    }
    if (i > 0) {
      const a = (i - 1) * 3, b = i * 3
      indices.push(a, a + 1, b, a + 1, b + 1, b)
      indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
