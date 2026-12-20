import { OBSERVED_JUNCTION_PEDESTRIAN_FENCE as fence, OBSERVED_PARKWAY_CROSSWALK as crossing } from './roadFixtures'
import { getRoadWidthAtDistance } from './constants'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import type { RoadPoint } from './route'
import { isSummitRoadSegmentOutside } from './summitRoadSurface'
import { SUMMIT_FENCE_BOUNDARY } from './summitRoadSurfaceData'

type Point = readonly [number, number]
const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const pointSegmentDistance = (p: Point, a: Point, b: Point) => {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t)
}
const segmentDistance = (a: Point, b: Point, c: Point, d: Point) => {
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b))
}

// 折返しの舗装外周に沿って柵を置き、横断歩道の出入口を開ける。
export const getJunctionPedestrianFenceRuns = (points: readonly RoadPoint[]): Point[][] => {
  const at = (station: number, offset: number): Point => {
    const p = getRoadRenderPointAtDistance(station, points)
    return [p.x - Math.cos(p.heading) * offset, p.z + Math.sin(p.heading) * offset]
  }
  const ring = SUMMIT_FENCE_BOUNDARY, lengths = [0]
  for (let i = 1; i < ring.length; i++) lengths.push(lengths[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]))
  const perimeter = lengths[lengths.length - 1]
  const project = (p: Point) => {
    let best = Infinity, distance = 0
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1], b = ring[i], dx = b[0] - a[0], dz = b[1] - a[1]
      const length = lengths[i] - lengths[i - 1]
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (length * length || 1)))
      const error = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t)
      if (error < best) { best = error; distance = lengths[i - 1] + length * t }
    }
    return distance
  }
  const start = project(at(fence.fromDistanceMeters, fence.lateralOffsetMeters * fence.side))
  const end = project(at(fence.toDistanceMeters, fence.lateralOffsetMeters * fence.side))
  const forward = (end - start + perimeter) % perimeter
  const span = forward <= perimeter / 2 ? forward : forward - perimeter
  const onRing = (distance: number): Point => {
    const s = (distance % perimeter + perimeter) % perimeter
    let i = 1
    while (i < lengths.length - 1 && lengths[i] < s) i++
    const t = (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1)
    return [ring[i - 1][0] + (ring[i][0] - ring[i - 1][0]) * t,
      ring[i - 1][1] + (ring[i][1] - ring[i - 1][1]) * t]
  }
  const halfWidth = getRoadWidthAtDistance(crossing.distanceMeters) / 2
  const stripes: Point[][] = []
  for (let i = 0; i < crossing.stripeCount; i++) {
    const center = crossing.distanceMeters + (i - (crossing.stripeCount - 1) / 2) * crossing.stripeCenterSpacingMeters
    const a = center - crossing.stripeWidthMeters / 2, b = center + crossing.stripeWidthMeters / 2
    stripes.push([at(a, -halfWidth), at(a, halfWidth), at(b, halfWidth), at(b, -halfWidth)])
  }
  const clear = (a: Point, b: Point) => stripes.every(stripe => {
    const inside = (p: Point) => {
      const signs = stripe.map((v, i) => cross(v, stripe[(i + 1) % 4], p))
      return signs.every(v => v >= 0) || signs.every(v => v <= 0)
    }
    return !inside(a) && !inside(b) && stripe.every((v, i) => segmentDistance(a, b, v, stripe[(i + 1) % 4]) >= 0.6)
  })
  const count = Math.max(1, Math.ceil(Math.abs(span) / 0.6))
  const runs: Point[][] = []
  let run: Point[] = []
  for (let i = 1; i <= count; i++) {
    const a = onRing(start + span * (i - 1) / count), b = onRing(start + span * i / count)
    if (clear(a, b) && isSummitRoadSegmentOutside(a, b)) {
      if (!run.length) run.push(a)
      run.push(b)
    } else if (run.length) { runs.push(run); run = [] }
  }
  if (run.length) runs.push(run)
  return runs.filter(run => {
    const last = run[run.length - 1]
    return Math.hypot(last[0] - run[0][0], last[1] - run[0][1]) >= 0.75
  }).map(run => {
    const posts = [run[0]]
    let i = 0
    while (i < run.length - 1) {
      let next = i + 1
      for (let j = i + 2; j < run.length; j++) {
        if (Math.hypot(run[j][0] - run[i][0], run[j][1] - run[i][1]) > fence.postSpacingMeters) break
        if (clear(run[i], run[j]) && isSummitRoadSegmentOutside(run[i], run[j])) next = j
      }
      posts.push(run[next]); i = next
    }
    return posts
  })
}
