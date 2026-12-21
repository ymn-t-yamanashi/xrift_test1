import type { RoadPoint } from './route'

// 道路設備の駅程と、描画中心線に沿った水平実長を対応させる。
const measures = new WeakMap<readonly RoadPoint[], Float64Array>()
const getMeasures = (points: readonly RoadPoint[]) => {
  if (points.length < 2) throw new RangeError('距離計算には道路の2点以上が必要です')
  let lengths = measures.get(points)
  if (lengths) return lengths
  lengths = new Float64Array(points.length)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    lengths[i] = lengths[i - 1] + Math.hypot(b.x - a.x, b.z - a.z)
  }
  measures.set(points, lengths)
  return lengths
}

export const getRouteHorizontalLength = (points: readonly RoadPoint[]) => getMeasures(points)[points.length - 1]

export const getRouteHorizontalDistance = (station: number, points: readonly RoadPoint[]) => {
  const lengths = getMeasures(points)
  if (station <= points[0].distanceMeters) return 0
  if (station >= points[points.length - 1].distanceMeters) return lengths[lengths.length - 1]
  let lo = 0, hi = points.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1
    if (points[mid].distanceMeters <= station) lo = mid
    else hi = mid
  }
  const t = (station - points[lo].distanceMeters) / (points[hi].distanceMeters - points[lo].distanceMeters)
  return lengths[lo] + (lengths[hi] - lengths[lo]) * t
}

export const getRouteStationAtHorizontalDistance = (distance: number, points: readonly RoadPoint[]) => {
  const lengths = getMeasures(points)
  if (distance <= 0) return points[0].distanceMeters
  if (distance >= lengths[lengths.length - 1]) return points[points.length - 1].distanceMeters
  let lo = 0, hi = lengths.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1
    if (lengths[mid] <= distance) lo = mid
    else hi = mid
  }
  const t = (distance - lengths[lo]) / (lengths[hi] - lengths[lo])
  return points[lo].distanceMeters + (points[hi].distanceMeters - points[lo].distanceMeters) * t
}
