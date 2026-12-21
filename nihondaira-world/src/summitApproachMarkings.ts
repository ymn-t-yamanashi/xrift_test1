import { BufferGeometry, Float32BufferAttribute } from 'three'
import { ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { getSummitPaintHeight } from './summitRoadSurface'
import type { RoadPoint } from './route'

// 2021年県オルソの白い導流帯。駅程・横位置・幅は画像からの概算。
export const SUMMIT_APPROACH_HATCH_PROFILE = [
  [6560, 0.85, 0], [6564, 0.85, 0.18], [6568, 0.9, 0.38],
  [6572, 0.9, 0.65], [6576, 0.95, 0.9], [6580, 1.1, 1.25],
  [6584, 1.5, 1.15], [6588, 1.8, 0.9], [6592, 2.1, 0.45],
  [6595, 2.2, 0], [6600, 1.8, 0],
] as const

export const SUMMIT_APPROACH_DIAMONDS = [
  { station: 6569.2, offset: -0.95, length: 4.5, width: 1.1 },
  { station: 6589.5, offset: -1.4, length: 4.5, width: 1.1 },
] as const

export const getSummitApproachHatch = (station: number): readonly [number, number] => {
  const profile = SUMMIT_APPROACH_HATCH_PROFILE
  const s = Math.max(profile[0][0], Math.min(profile[profile.length - 1][0], station))
  for (let i = 1; i < profile.length; i++) {
    const [a, ac, aw] = profile[i - 1], [b, bc, bw] = profile[i]
    if (s > b) continue
    const t = (s - a) / (b - a)
    return [ac + (bc - ac) * t, aw + (bw - aw) * t]
  }
  return [1.8, 0]
}

export const createSummitApproachMarkings = (points: readonly RoadPoint[]) => {
  const vertices: number[] = [], indices: number[] = []
  type PaintPoint = readonly [number, number]
  const vertex = ([station, offset]: PaintPoint) => {
    const p = getRoadRenderPointAtDistance(station, points), n = getRoadCorridorNormalAtDistance(points, station)
    const x = p.x + n.x * offset, z = p.z + n.z * offset
    const base = p.y + getRoadCrossfallHeight(offset, station)
    vertices.push(x, getSummitPaintHeight(points, station, x, z, base) + ROAD_SURFACE_Y_OFFSET_METERS + 0.006, z)
  }
  const quad = (a: PaintPoint, b: PaintPoint, c: PaintPoint, d: PaintPoint) => {
    const start = vertices.length / 3
    vertex(a); vertex(b); vertex(c); vertex(d)
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3)
  }
  const border = (s: number, side: number, delta: number): PaintPoint => {
    const [center, width] = getSummitApproachHatch(s)
    return [s, center + side * width / 2 + delta]
  }
  for (let s = 6560; s < 6600; s += 0.2) for (const side of [-1, 1]) {
    const end = Math.min(6600, s + 0.2)
    quad(border(s, side, -0.07), border(end, side, -0.07), border(s, side, 0.07), border(end, side, 0.07))
  }
  for (let s = 6566; s < 6591; s += 1.8) {
    const [, width] = getSummitApproachHatch(s)
    if (width < 0.3) continue
    const point = (t: number, ds: number): PaintPoint => {
      const at = s + t * 0.85 + ds, [center, w] = getSummitApproachHatch(at)
      return [at, center + (0.5 - t) * w]
    }
    for (let j = 0; j < 6; j++) {
      const a = j / 6, b = (j + 1) / 6
      quad(point(a, -0.14), point(b, -0.14), point(a, 0.14), point(b, 0.14))
    }
  }
  // 横断歩道の予告を示す菱形。内側を空けて路面色を残す。
  for (const diamond of SUMMIT_APPROACH_DIAMONDS) {
    const { station: s, offset: o, length, width } = diamond
    const outer: PaintPoint[] = [[s - length / 2, o], [s, o + width / 2], [s + length / 2, o], [s, o - width / 2]]
    const inner: PaintPoint[] = [[s - length / 2 + 0.55, o], [s, o + width / 2 - 0.2],
      [s + length / 2 - 0.55, o], [s, o - width / 2 + 0.2]]
    const lerp = (a: PaintPoint, b: PaintPoint, t: number): PaintPoint => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    for (let i = 0; i < 4; i++) for (let j = 0; j < 12; j++) {
      const n = (i + 1) % 4, a = j / 12, b = (j + 1) / 12
      quad(lerp(outer[i], outer[n], a), lerp(outer[i], outer[n], b),
        lerp(inner[i], inner[n], a), lerp(inner[i], inner[n], b))
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
