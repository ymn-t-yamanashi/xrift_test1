import { getRoadSurfaceWidthAtDistance } from './constants'
import { isAerialMedianAt } from './aerialRoadMedian'
import { getRoadCorridorNormal } from './roadGeometry'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { OBSERVED_ORANGE_CENTERLINE_OFFSETS } from './observedOrangeCenterline'
import { OBSERVED_ROAD_EDGE_OFFSETS } from './observedRoadEdgeOffsets'
import { SUMMIT_ROAD_FROM, SUMMIT_ROAD_TO } from './summitRoadRange'
import { OBSERVED_ADDITIONAL_WHITE_DASHED_CENTERLINES, OBSERVED_FAINT_CENTERLINE_SECTIONS, OBSERVED_SUMMIT_WHITE_FRAGMENTS, OBSERVED_WHITE_DASHED_CENTERLINE, OBSERVED_WHITE_SOLID_CENTERLINES } from './roadFixtures'
import type { RoadPoint } from './route'

type WhiteCenterLineSection = {
  fromDistanceMeters: number
  toDistanceMeters: number
  dashLengthMeters: number
  gapLengthMeters: number
  widthMeters: number
  patternOffsetMeters?: number
  lateralOffsetMeters?: number
  endLateralOffsetMeters?: number
}
export const WHITE_CENTERLINE_SECTIONS: readonly WhiteCenterLineSection[] = [
  OBSERVED_WHITE_DASHED_CENTERLINE,
  ...OBSERVED_ADDITIONAL_WHITE_DASHED_CENTERLINES,
  ...OBSERVED_WHITE_SOLID_CENTERLINES.map(section => ({
    ...section,
    dashLengthMeters: section.toDistanceMeters - section.fromDistanceMeters,
    gapLengthMeters: 0,
  })),
  ...OBSERVED_SUMMIT_WHITE_FRAGMENTS.map(([from, to, offset]) => ({
    fromDistanceMeters: from, toDistanceMeters: to, widthMeters: 0.14,
    lateralOffsetMeters: offset, dashLengthMeters: to - from, gapLengthMeters: 0,
  })),
]
export const ROAD_MESH_MAX_SPAN_METERS = 1
export const ROAD_MESH_MAX_ERROR_METERS = 0.0008
const isUnmarkedCenterLineAt = (distance: number) =>
  (distance >= 6627 && distance < 6658)
  || OBSERVED_FAINT_CENTERLINE_SECTIONS.some(s => distance >= s.fromDistanceMeters && distance < s.toDistanceMeters)

export const getWhiteCenterLineOffset = (distance: number, section: WhiteCenterLineSection) => {
  const start = section.lateralOffsetMeters ?? 0
  const end = section.endLateralOffsetMeters ?? start
  const t = Math.max(0, Math.min(1, (distance - section.fromDistanceMeters) / (section.toDistanceMeters - section.fromDistanceMeters)))
  return start * (1 - t) + end * t
}

export const getWhiteCenterLineProgress = (
  distance: number,
  section: { fromDistanceMeters: number; dashLengthMeters: number; gapLengthMeters: number; patternOffsetMeters?: number },
) => (distance - section.fromDistanceMeters + (section.patternOffsetMeters ?? 0))
  % (section.dashLengthMeters + section.gapLengthMeters)

export const hasOrangeCenterLineAt = (distance: number) =>
  !isAerialMedianAt(distance)
  && !isUnmarkedCenterLineAt(distance)
  && !WHITE_CENTERLINE_SECTIONS.some((section) => distance >= section.fromDistanceMeters && distance < section.toDistanceMeters)

// 元の0.1m区間の塗装境界を保持するため、各区間の種類と破線番号を識別する。
export const getRoadSegmentStyle = (distance: number) => {
  if (isAerialMedianAt(distance)) return 'aerial-median'
  const section = WHITE_CENTERLINE_SECTIONS.find((s) => distance >= s.fromDistanceMeters && distance < s.toDistanceMeters)
  if (!section && isUnmarkedCenterLineAt(distance)) return 'unmarked'
  if (!section) return 'orange'
  const progress = distance - section.fromDistanceMeters + (section.patternOffsetMeters ?? 0)
  const period = section.dashLengthMeters + section.gapLengthMeters
  return `${section.fromDistanceMeters}:${Math.floor(progress / period)}:${getWhiteCenterLineProgress(distance, section) < section.dashLengthMeters}`
}

// 道路の両端を元の全点と照合し、塗装の切替点を残して描画用の断面を選ぶ。
export const getRoadMeshSampleIndices = (points: readonly RoadPoint[]) => {
  if (points.length < 2) return points.map((_, index) => index)
  const edges = new Float64Array(points.length * 7)
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i], n = getRoadCorridorNormal(points, i)
    const half = getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
    edges.set([p.x + n.x * half, p.y + getRoadCrossfallHeight(half, p.distanceMeters), p.z + n.z * half,
      p.x - n.x * half, p.y + getRoadCrossfallHeight(-half, p.distanceMeters), p.z - n.z * half, p.y], i * 7)
  }
  const selected = [0]
  const append = (start: number, end: number) => {
    let worst = 0, split = -1
    const span = points[end].distanceMeters - points[start].distanceMeters
    for (let i = start + 1; i < end; i += 1) {
      const t = (points[i].distanceMeters - points[start].distanceMeters) / span
      for (let axis = 0; axis < 7; axis += 1) {
        const error = Math.abs(edges[i * 7 + axis] - (edges[start * 7 + axis] * (1 - t) + edges[end * 7 + axis] * t))
        if (error > worst) { worst = error; split = i }
      }
    }
    // 各軸の誤差を抑え、3次元の端点誤差も上限以内に収める。
    // 白い中央線は厚さ1mmのため、その区間の路面断面を細かく残す。
    const middle = (points[start].distanceMeters + points[end].distanceMeters) / 2
    const whiteCenterLine = WHITE_CENTERLINE_SECTIONS.some(s => middle >= s.fromDistanceMeters && middle < s.toDistanceMeters)
    const tolerance = whiteCenterLine ? 0.0003 : ROAD_MESH_MAX_ERROR_METERS
    if (split >= 0 && worst > tolerance / Math.sqrt(3)) {
      append(start, split)
      append(split, end)
    } else selected.push(end)
  }
  let start = 0, previousStyle = getRoadSegmentStyle((points[0].distanceMeters + points[1].distanceMeters) / 2)
  for (let i = 1; i < points.length - 1; i += 1) {
    const midpoint = (points[i].distanceMeters + points[i + 1].distanceMeters) / 2
    const style = getRoadSegmentStyle(midpoint)
    // 山頂手前の細い白線に路面の横断勾配を追従させる。
    const summitMarkings = midpoint >= 6359 && midpoint < 6560
    const maxSpan = summitMarkings ? 0.2 + 1e-8 : ROAD_MESH_MAX_SPAN_METERS
    if (style !== previousStyle || points[i + 1].distanceMeters - points[start].distanceMeters > maxSpan) {
      append(start, i)
      start = i
    }
    previousStyle = style
  }
  append(start, points.length - 1)
  // 舗装面の接合断面を必ず描画断面に残す。
  const anchors = new Set([SUMMIT_ROAD_FROM, SUMMIT_ROAD_TO, ...OBSERVED_ORANGE_CENTERLINE_OFFSETS.map(([d]) => d),
    ...OBSERVED_ROAD_EDGE_OFFSETS.flatMap(section => section.points.map(([d]) => d))])
  const included = new Set(selected)
  points.forEach((p, index) => {
    const nearest = Math.round(p.distanceMeters * 10) / 10
    if (Math.abs(p.distanceMeters - nearest) < 1e-7 && anchors.has(nearest) && !included.has(index)) selected.push(index)
  })
  return selected.sort((a, b) => a - b)
}
