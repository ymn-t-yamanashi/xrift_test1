import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance, ROAD_RENDER_POINTS } from './roadGeometry'
import { getRoadsideParkingHeight } from './roadsideParking'
import { getRoadsidePavementHeight } from './roadsidePavement'
import { getRoadsidePulloutWidth, ROADSIDE_PULLOUT } from './roadsidePulloutData'
import { GUARDRAIL_GEOMETRY, GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS } from './roadFixtures'
import { getGuardrailCenter } from './guardrailGeometry'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

export const getRoadsidePulloutPoint = (station: number, offset: number, points: readonly RoadPoint[]) => {
  const p = getRoadRenderPointAtDistance(station, points), n = getRoadCorridorNormalAtDistance(points, station)
  return { x: p.x + n.x * offset * ROADSIDE_PULLOUT.side, z: p.z + n.z * offset * ROADSIDE_PULLOUT.side }
}

// 地形の描画面に合わせて路端から張り出しまでをつなぐ。
export const createRoadsidePulloutGeometry = (points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const rows = (ROADSIDE_PULLOUT.to - ROADSIDE_PULLOUT.from) * 4, columns = 12
  for (let i = 0; i <= rows; i++) {
    const station = ROADSIDE_PULLOUT.from + i / 4
    const half = getRoadSurfaceWidthAtDistance(station) / 2, width = getRoadsidePulloutWidth(station)
    for (let j = 0; j <= columns; j++) {
      const t = j / columns, offset = half - 0.12 + (width + 0.12) * t
      const { x, z } = getRoadsidePulloutPoint(station, offset, points)
      positions.push(x, getRoadsidePavementHeight(station, offset, ROADSIDE_PULLOUT.side, t, x, z, points, index), z)
      uvs.push(x / 12, z / 12)
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
    const a = i * (columns + 1) + j, b = a + columns + 1
    indices.push(a, b, a + 1, a + 1, b, b + 1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.computeBoundingSphere()
  return geometry
}

// 目に見えない柵を拡幅の外側へ移し、両端で既存柵につなぐ。
export const createRoadsidePulloutBarrier = (points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const { from, to, side } = ROADSIDE_PULLOUT
  const samples: { x: number; y: number; z: number }[] = []
  for (let station = from; station <= to; station += 0.5) {
    const half = getRoadSurfaceWidthAtDistance(station) / 2
    const blend = smooth(Math.min(station - from, to - station) / 3)
    const clearance = GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
      + (getRoadsidePulloutWidth(station) + 2 - GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS) * blend
    const { x, z } = getRoadsidePulloutPoint(station, half + clearance, points)
    samples.push({ x, z, y: getRoadsideParkingHeight(x, z, points, index) + GUARDRAIL_GEOMETRY.beamCenterHeightMeters })
  }
  for (const [station, sampleIndex] of [[from, 0], [to, samples.length - 1]] as const) {
    const pointIndex = points.findIndex(p => Math.abs(p.distanceMeters - station) < 1e-7)
    if (pointIndex < 0) throw new Error('拡幅端の道路断面がありません')
    const center = getGuardrailCenter(points, pointIndex, side)
    const correction = center.y - samples[sampleIndex].y
    for (let i = 0; i < samples.length; i++) {
      const distance = Math.abs(i - sampleIndex) * 0.5
      samples[i].y += correction * (1 - smooth(distance / 2))
    }
  }
  return samples.slice(1).map((b, i) => {
    const a = samples[i], length = Math.hypot(b.x - a.x, b.z - a.z)
    return { position: [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2] as [number, number, number],
      angle: Math.atan2(b.x - a.x, b.z - a.z), length }
  })
}

const outline = (() => {
  const points: { x: number; z: number }[] = []
  for (const direction of [1, -1]) {
    for (let i = 0; i <= (ROADSIDE_PULLOUT.to - ROADSIDE_PULLOUT.from) * 4; i++) {
      const station = direction === 1 ? ROADSIDE_PULLOUT.from + i / 4 : ROADSIDE_PULLOUT.to - i / 4
      const half = getRoadSurfaceWidthAtDistance(station) / 2
      const offset = direction === 1 ? half - 0.12 : half + getRoadsidePulloutWidth(station)
      points.push(getRoadsidePulloutPoint(station, offset, ROAD_RENDER_POINTS))
    }
  }
  return points
})()
const bounds = { minX: Math.min(...outline.map(p => p.x)), maxX: Math.max(...outline.map(p => p.x)),
  minZ: Math.min(...outline.map(p => p.z)), maxZ: Math.max(...outline.map(p => p.z)) }

// 樹木や草が舗装面を覆わないようにする。
export const isNearRoadsidePullout = (x: number, z: number, margin = 0) => {
  if (x < bounds.minX - margin || x > bounds.maxX + margin || z < bounds.minZ - margin || z > bounds.maxZ + margin) return false
  let inside = false
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length], dx = b.x - a.x, dz = b.z - a.z
    if ((a.z > z) !== (b.z > z) && x < a.x + dx * (z - a.z) / dz) inside = !inside
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    if (Math.hypot(x - a.x - t * dx, z - a.z - t * dz) <= margin + 1e-8) return true
  }
  return inside
}
