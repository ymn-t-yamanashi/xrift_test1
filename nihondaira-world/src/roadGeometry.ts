import { ROAD_WIDTH_PROFILE, ROAD_WIDTH_TRANSITION_HALF_LENGTH_METERS } from './constants'
import { getEstimatedRouteHeight } from './estimatedElevation'
import { getObservedRoadCenterOffset } from './observedRoadCenters'
import { OBSERVED_CURVE_FIXTURE, OBSERVED_GUARDRAIL_GAPS, OBSERVED_LOW_RETAINING_WALLS, OBSERVED_WEATHERED_GUARDRAIL } from './roadFixtures'
import {
  COURSE_END_DISTANCE_METERS,
  COURSE_START_DISTANCE_METERS,
  HISTORIC_PEDESTRIAN_BRIDGE,
  ROAD_CENTERLINE_POINTS,
  TUNNEL,
  type RoadPoint,
  type RouteWorldPoint,
} from './route'

export const getRouteNormal = (points: readonly RouteWorldPoint[], index: number) => {
  const previous = points[Math.max(0, index - 1)]
  const next = points[Math.min(points.length - 1, index + 1)]
  const dx = next.x - previous.x
  const dz = next.z - previous.z
  const length = Math.hypot(dx, dz) || 1
  return { x: -dz / length, z: dx / length }
}

export const getRouteMiterNormal = (points: readonly RouteWorldPoint[], index: number) => {
  if (index === 0 || index === points.length - 1) return getRouteNormal(points, index)
  const previous = points[index - 1]
  const point = points[index]
  const next = points[index + 1]
  const incomingLength = Math.hypot(point.x - previous.x, point.z - previous.z) || 1
  const outgoingLength = Math.hypot(next.x - point.x, next.z - point.z) || 1
  const incomingNormal = { x: -(point.z - previous.z) / incomingLength, z: (point.x - previous.x) / incomingLength }
  const outgoingNormal = { x: -(next.z - point.z) / outgoingLength, z: (next.x - point.x) / outgoingLength }
  const bisectorLength = Math.hypot(incomingNormal.x + outgoingNormal.x, incomingNormal.z + outgoingNormal.z)
  if (bisectorLength < 0.001) return outgoingNormal
  const x = (incomingNormal.x + outgoingNormal.x) / bisectorLength
  const z = (incomingNormal.z + outgoingNormal.z) / bisectorLength
  const alignment = Math.max(0.25, Math.abs(x * incomingNormal.x + z * incomingNormal.z))
  const scale = Math.min(4, 1 / alignment)
  return { x: x * scale, z: z * scale }
}

// 道路幅より短い折れで断面が反転しないよう、前後3mの線形から横断方向を求める。
export const getRoadCorridorNormalAtDistance = (points: readonly RoadPoint[], d: number) => {
  if (points.length < 2) return { x: 0, z: 1 }
  const a = getRoadRenderPointAtDistance(Math.max(points[0].distanceMeters, d - 3), points)
  const b = getRoadRenderPointAtDistance(Math.min(points[points.length - 1].distanceMeters, d + 3), points)
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  return length > 1e-8 ? { x: -(b.z - a.z) / length, z: (b.x - a.x) / length } : { x: 0, z: 1 }
}
export const getRoadCorridorNormal = (points: readonly RoadPoint[], index: number) =>
  getRoadCorridorNormalAtDistance(points, points[index].distanceMeters)

export const ROAD_RENDER_SAMPLE_SPACING_METERS = 0.1

// 短い間隔で並ぶ線形点の急な方向変化を、距離に沿って滑らかにする。
// 高さと距離標は維持し、始終点の位置も固定する。
export const smoothRoadHorizontalAlignment = (points: readonly RoadPoint[]): RoadPoint[] => {
  if (points.length < 3) return [...points]
  const radius = 6, step = 0.5
  const x = new Float64Array(points.length), z = new Float64Array(points.length)
  let totalWeight = 0
  for (let offset = -radius; offset <= radius; offset += step) {
    const weight = (1 + Math.cos(Math.PI * offset / radius)) / 2
    if (weight < 1e-12) continue
    totalWeight += weight
    let segment = 0
    for (let i = 0; i < points.length; i += 1) {
      const station = Math.max(points[0].distanceMeters,
        Math.min(points[points.length - 1].distanceMeters, points[i].distanceMeters + offset))
      while (segment < points.length - 2 && points[segment + 1].distanceMeters < station) segment += 1
      const a = points[segment], b = points[segment + 1]
      const t = (station - a.distanceMeters) / (b.distanceMeters - a.distanceMeters || 1)
      x[i] += weight * (a.x + (b.x - a.x) * t)
      z[i] += weight * (a.z + (b.z - a.z) * t)
    }
  }
  return points.map((point, i) => {
    const edgeDistance = Math.min(point.distanceMeters - points[0].distanceMeters,
      points[points.length - 1].distanceMeters - point.distanceMeters)
    if (edgeDistance === 0) return point
    const t = Math.min(1, Math.max(0, edgeDistance / radius))
    const blend = t * t * (3 - 2 * t)
    return { ...point, x: point.x + (x[i] / totalWeight - point.x) * blend,
      z: point.z + (z[i] / totalWeight - point.z) * blend }
  })
}

// 山頂交差部の急な折返しを、県オルソで確認した舗装内で丸める。
// 駅程・縦断高を保ち、交差部から離れるにつれて従来の線形へ戻す。
export const smoothSummitTurn = (points: readonly RoadPoint[]): RoadPoint[] => {
  const center = 6641.735, radius = 16
  return points.map(point => {
    const distance = Math.abs(point.distanceMeters - center)
    if (distance >= 50) return point
    const t = Math.min(1, (50 - distance) / 20)
    const blend = t * t * (3 - 2 * t)
    let x = 0, z = 0, weight = 0
    for (let offset = -radius; offset <= radius; offset += 0.5) {
      const w = (1 + Math.cos(Math.PI * offset / radius)) / 2
      if (w < 1e-12) continue
      const sample = getRoadRenderPointAtDistance(point.distanceMeters + offset, points)
      x += sample.x * w; z += sample.z * w; weight += w
    }
    return { ...point, x: point.x + (x / weight - point.x) * blend,
      z: point.z + (z / weight - point.z) * blend }
  })
}

const getTangent = (points: readonly RoadPoint[], index: number, axis: 'x' | 'y' | 'z') => {
  const previous = points[Math.max(0, index - 1)]
  const next = points[Math.min(points.length - 1, index + 1)]
  const stationSpan = next.distanceMeters - previous.distanceMeters
  return stationSpan === 0 ? 0 : (next[axis] - previous[axis]) / stationSpan
}

const interpolateHermite = (
  points: readonly RoadPoint[],
  segmentIndex: number,
  distanceMeters: number,
  axis: 'x' | 'y' | 'z',
) => {
  const start = points[segmentIndex]
  const end = points[segmentIndex + 1]
  const span = end.distanceMeters - start.distanceMeters
  const t = (distanceMeters - start.distanceMeters) / span
  const t2 = t * t
  const t3 = t2 * t
  const startTangent = getTangent(points, segmentIndex, axis) * span
  const endTangent = getTangent(points, segmentIndex + 1, axis) * span
  return (2 * t3 - 3 * t2 + 1) * start[axis]
    + (t3 - 2 * t2 + t) * startTangent
    + (-2 * t3 + 3 * t2) * end[axis]
    + (t3 - t2) * endTangent
}

const getHermiteDirection = (points: readonly RoadPoint[], index: number, station: number, axis: 'x' | 'z') => {
  const start = points[index], end = points[index + 1]
  const span = end.distanceMeters - start.distanceMeters
  const t = (station - start.distanceMeters) / span, t2 = t * t
  return (6 * t2 - 6 * t) * start[axis] + (3 * t2 - 4 * t + 1) * span * getTangent(points, index, axis)
    + (-6 * t2 + 6 * t) * end[axis] + (3 * t2 - 2 * t) * span * getTangent(points, index + 1, axis)
}

export const createRoadRenderPoints = (
  sourcePoints: readonly RoadPoint[] = ROAD_CENTERLINE_POINTS,
  smoothAlignment = true,
) => {
  const distances = new Set<number>()
  const routeStart = sourcePoints[0].distanceMeters
  const routeEnd = sourcePoints[sourcePoints.length - 1].distanceMeters
  for (let sampleIndex = 0; ; sampleIndex += 1) {
    const distance = routeStart + sampleIndex * ROAD_RENDER_SAMPLE_SPACING_METERS
    if (distance >= routeEnd) break
    distances.add(distance)
  }
  distances.add(routeEnd)
  sourcePoints.forEach((point) => distances.add(point.distanceMeters))
  ROAD_WIDTH_PROFILE.slice(1).forEach((segment) => {
    distances.add(segment.fromDistanceMeters - ROAD_WIDTH_TRANSITION_HALF_LENGTH_METERS)
    distances.add(segment.fromDistanceMeters)
    distances.add(segment.fromDistanceMeters + ROAD_WIDTH_TRANSITION_HALF_LENGTH_METERS)
  })
  // 柵の端点を描画線に含め、梁と終端支柱が同じ断面を使うようにする。
  const fixtureRanges = [...OBSERVED_GUARDRAIL_GAPS, ...OBSERVED_LOW_RETAINING_WALLS,
    OBSERVED_CURVE_FIXTURE, OBSERVED_WEATHERED_GUARDRAIL]
  for (const range of fixtureRanges) {
    for (const distance of [range.fromDistanceMeters, range.toDistanceMeters]) {
      if (distance >= routeStart && distance <= routeEnd) distances.add(distance)
    }
  }
  distances.add(COURSE_START_DISTANCE_METERS)
  distances.add(COURSE_END_DISTANCE_METERS)
  distances.add(HISTORIC_PEDESTRIAN_BRIDGE.distanceMeters)
  distances.add(TUNNEL.fromMeters)
  distances.add(TUNNEL.toMeters)

  const sortedDistances = [...distances].filter(d => d >= routeStart && d <= routeEnd).sort((left, right) => left - right)
  let segmentIndex = 0
  const rendered = sortedDistances.map((distanceMeters): RoadPoint => {
    while (segmentIndex < sourcePoints.length - 2 && sourcePoints[segmentIndex + 1].distanceMeters < distanceMeters) {
      segmentIndex += 1
    }

    const start = sourcePoints[segmentIndex]
    const end = sourcePoints[segmentIndex + 1]
    const point = distanceMeters === start.distanceMeters ? start : distanceMeters === end.distanceMeters ? end : {
      distanceMeters,
      x: interpolateHermite(sourcePoints, segmentIndex, distanceMeters, 'x'),
      // 本線は縦断の補間を直接使い、水平線形用の接線による高さのずれを防ぐ。
      y: sourcePoints === ROAD_CENTERLINE_POINTS
        ? getEstimatedRouteHeight(distanceMeters)
        : interpolateHermite(sourcePoints, segmentIndex, distanceMeters, 'y'),
      z: interpolateHermite(sourcePoints, segmentIndex, distanceMeters, 'z'),
    }
    const offset = sourcePoints === ROAD_CENTERLINE_POINTS ? getObservedRoadCenterOffset(distanceMeters) : 0
    if (offset === 0) return point
    // 白線候補の中点に水平位置だけを合わせ、縦断標高は維持する。
    const dx = getHermiteDirection(sourcePoints, segmentIndex, distanceMeters, 'x')
    const dz = getHermiteDirection(sourcePoints, segmentIndex, distanceMeters, 'z')
    const length = Math.hypot(dx, dz) || 1
    return { ...point, x: point.x - dz / length * offset, z: point.z + dx / length * offset }
  })
  return sourcePoints === ROAD_CENTERLINE_POINTS && smoothAlignment
    ? smoothSummitTurn(smoothRoadHorizontalAlignment(rendered)) : rendered
}

export const getRoadRenderPointAtDistance = (distanceMeters: number, points: readonly RoadPoint[] = ROAD_RENDER_POINTS) => {
  let low = 0
  let high = points.length - 1
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (points[middle].distanceMeters < distanceMeters) low = middle + 1
    else high = middle
  }

  const endIndex = Math.max(1, low)
  const start = points[endIndex - 1]
  const end = points[endIndex]
  const fraction = (distanceMeters - start.distanceMeters) / (end.distanceMeters - start.distanceMeters || 1)
  return {
    x: start.x + (end.x - start.x) * fraction,
    y: start.y + (end.y - start.y) * fraction,
    z: start.z + (end.z - start.z) * fraction,
    heading: Math.atan2(end.x - start.x, end.z - start.z),
  }
}

export const ROAD_RENDER_POINTS = createRoadRenderPoints()

export const getRoadRenderSlice = (fromMeters: number, toMeters: number, points = ROAD_RENDER_POINTS) => [
  getRoadRenderPointAtDistance(fromMeters, points),
  ...points.filter((point) => point.distanceMeters > fromMeters && point.distanceMeters < toMeters),
  getRoadRenderPointAtDistance(toMeters, points),
]
