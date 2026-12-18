import { ROAD_WIDTH_PROFILE } from './constants'
import {
  COURSE_END_DISTANCE_METERS,
  COURSE_START_DISTANCE_METERS,
  HISTORIC_PEDESTRIAN_BRIDGE,
  ROAD_CENTERLINE_POINTS,
  type RoadPoint,
} from './route'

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

export const createRoadRenderPoints = (sourcePoints: readonly RoadPoint[] = ROAD_CENTERLINE_POINTS) => {
  const distances = new Set<number>()
  const routeEnd = sourcePoints[sourcePoints.length - 1].distanceMeters
  for (let distance = sourcePoints[0].distanceMeters; distance < routeEnd; distance += 1) distances.add(distance)
  distances.add(routeEnd)
  sourcePoints.forEach((point) => distances.add(point.distanceMeters))
  ROAD_WIDTH_PROFILE.slice(1).forEach((segment) => distances.add(segment.fromDistanceMeters))
  distances.add(COURSE_START_DISTANCE_METERS)
  distances.add(COURSE_END_DISTANCE_METERS)
  distances.add(HISTORIC_PEDESTRIAN_BRIDGE.distanceMeters)

  const sortedDistances = [...distances].sort((left, right) => left - right)
  let segmentIndex = 0
  return sortedDistances.map((distanceMeters): RoadPoint => {
    while (segmentIndex < sourcePoints.length - 2 && sourcePoints[segmentIndex + 1].distanceMeters < distanceMeters) {
      segmentIndex += 1
    }

    const start = sourcePoints[segmentIndex]
    const end = sourcePoints[segmentIndex + 1]
    if (distanceMeters === start.distanceMeters) return start
    if (distanceMeters === end.distanceMeters) return end

    return {
      distanceMeters,
      x: interpolateHermite(sourcePoints, segmentIndex, distanceMeters, 'x'),
      y: interpolateHermite(sourcePoints, segmentIndex, distanceMeters, 'y'),
      z: interpolateHermite(sourcePoints, segmentIndex, distanceMeters, 'z'),
    }
  })
}

export const ROAD_RENDER_POINTS = createRoadRenderPoints()

export const getRoadRenderPointAtDistance = (distanceMeters: number, points = ROAD_RENDER_POINTS) => {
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

export const getRoadRenderSlice = (fromMeters: number, toMeters: number, points = ROAD_RENDER_POINTS) => [
  getRoadRenderPointAtDistance(fromMeters, points),
  ...points.filter((point) => point.distanceMeters > fromMeters && point.distanceMeters < toMeters),
  getRoadRenderPointAtDistance(toMeters, points),
]
