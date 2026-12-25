import type { RoadPoint } from './route'

export const getRoutePointWindow = (
  points: readonly RoadPoint[], centerDistanceMeters: number, radiusMeters: number,
) => {
  if (!Number.isFinite(centerDistanceMeters) || !Number.isFinite(radiusMeters) || radiusMeters <= 0 || points.length < 2) {
    throw new RangeError('経路ストリーミング範囲が不正です')
  }
  const startDistanceMeters = Math.max(points[0].distanceMeters, centerDistanceMeters - radiusMeters)
  const endDistanceMeters = Math.min(points[points.length - 1].distanceMeters, centerDistanceMeters + radiusMeters)
  const lowerBound = (distance: number) => {
    let low = 0, high = points.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (points[middle].distanceMeters < distance) low = middle + 1
      else high = middle
    }
    return low
  }
  const first = Math.max(0, lowerBound(startDistanceMeters) - 1)
  const last = Math.min(points.length, lowerBound(endDistanceMeters) + 1)
  if (last - first < 2) throw new RangeError('経路ストリーミング範囲に道路点がありません')
  return { points: points.slice(first, last), startDistanceMeters, endDistanceMeters }
}

export const routeWindowContainsDistance = (points: readonly RoadPoint[], distanceMeters: number, paddingMeters = 0) =>
  Number.isFinite(distanceMeters) && Number.isFinite(paddingMeters) && paddingMeters >= 0
  && distanceMeters >= points[0].distanceMeters - paddingMeters
  && distanceMeters <= points[points.length - 1].distanceMeters + paddingMeters

export const routeWindowContainsRange = (
  points: readonly RoadPoint[], startDistanceMeters: number, endDistanceMeters: number, paddingMeters = 0,
) => Number.isFinite(startDistanceMeters) && Number.isFinite(endDistanceMeters)
  && Number.isFinite(paddingMeters) && paddingMeters >= 0 && endDistanceMeters >= startDistanceMeters
  && startDistanceMeters >= points[0].distanceMeters + paddingMeters
  && endDistanceMeters <= points[points.length - 1].distanceMeters - paddingMeters

export const findNearestRoutePointIndex = (points: readonly RoadPoint[], distanceMeters: number) => {
  if (!Number.isFinite(distanceMeters) || points.length === 0
    || distanceMeters < points[0].distanceMeters || distanceMeters > points[points.length - 1].distanceMeters) return null
  let low = 0, high = points.length - 1
  while (low < high) {
    const middle = (low + high) >>> 1
    if (points[middle].distanceMeters < distanceMeters) low = middle + 1
    else high = middle
  }
  if (low === 0) return 0
  const previous = low - 1
  return distanceMeters - points[previous].distanceMeters <= points[low].distanceMeters - distanceMeters ? previous : low
}

export const routeWindowOverlapsRange = (
  points: readonly RoadPoint[], startDistanceMeters: number, endDistanceMeters: number,
) => Number.isFinite(startDistanceMeters) && Number.isFinite(endDistanceMeters)
  && endDistanceMeters >= points[0].distanceMeters && startDistanceMeters <= points[points.length - 1].distanceMeters
