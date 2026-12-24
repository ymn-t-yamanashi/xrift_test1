import type { RoadPoint } from './route'

// 距離順の道路点を二分探索し、線形補間と横断方向を取得する。
export const getRouteFrame = (points: readonly RoadPoint[], distanceMeters: number) => {
  const boundedDistance = Math.max(points[0].distanceMeters, Math.min(points[points.length - 1].distanceMeters, distanceMeters))
  let low = 0, high = points.length - 2
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (points[middle + 1].distanceMeters < boundedDistance) low = middle + 1
    else high = middle
  }
  const start = points[low], end = points[low + 1]
  const fraction = (boundedDistance - start.distanceMeters) / (end.distanceMeters - start.distanceMeters || 1)
  const point = {
    distanceMeters: boundedDistance,
    x: start.x + (end.x - start.x) * fraction,
    y: start.y + (end.y - start.y) * fraction,
    z: start.z + (end.z - start.z) * fraction,
  }
  const dx = end.x - start.x, dz = end.z - start.z
  const horizontalLength = Math.hypot(dx, dz) || 1
  return { point, heading: Math.atan2(dx, dz), normal: { x: -dz / horizontalLength, z: dx / horizontalLength } }
}
