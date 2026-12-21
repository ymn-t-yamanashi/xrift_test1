import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import type { RoadPoint } from './route'

// 2021年の静岡県オルソ画像で見える中央の二重線。横位置と幅は画像からの推定。
// 各組は駅程、中心線からの横位置、二重線の中心間隔を表す。
export const AERIAL_MEDIAN_PROFILE = [
  [3595, 0, 0], [3600, -0.05, 0.65], [3605, -0.3, 1.0],
  [3610, -0.4, 1.2], [3615, -0.1, 1.4], [3620, -0.6, 1.6],
  [3625, -0.7, 1.4], [3630, -0.4, 1.6], [3635, 0.1, 1.4],
  [3640, 0.1, 1.4], [3645, -0.5, 1.4], [3650, -0.7, 1.4],
  [3655, -0.5, 1.4], [3660, -0.4, 1.2], [3665, 0.3, 0.6],
  [3670, 0.3, 0.14], [3678, 0, 0],
] as const

export const isAerialMedianAt = (station: number) =>
  station >= AERIAL_MEDIAN_PROFILE[0][0] && station < AERIAL_MEDIAN_PROFILE[AERIAL_MEDIAN_PROFILE.length - 1][0]

export const getAerialMedianAt = (station: number): readonly [number, number] => {
  const profile = AERIAL_MEDIAN_PROFILE
  const s = Math.max(profile[0][0], Math.min(profile[profile.length - 1][0], station))
  const slope = (i: number, column: 1 | 2) => {
    if (i === 0 || i === profile.length - 1) return 0
    const before = (profile[i][column] - profile[i - 1][column]) / (profile[i][0] - profile[i - 1][0])
    const after = (profile[i + 1][column] - profile[i][column]) / (profile[i + 1][0] - profile[i][0])
    return before * after <= 0 ? 0 : 2 * before * after / (before + after)
  }
  for (let i = 1; i < profile.length; i++) {
    const [a, ac, aw] = profile[i - 1], [b, bc, bw] = profile[i]
    if (s > b) continue
    const t = (s - a) / (b - a), t2 = t * t, t3 = t2 * t
    const interpolate = (start: number, end: number, column: 1 | 2) =>
      (2 * t3 - 3 * t2 + 1) * start + (t3 - 2 * t2 + t) * (b - a) * slope(i - 1, column)
      + (-2 * t3 + 3 * t2) * end + (t3 - t2) * (b - a) * slope(i, column)
    return [interpolate(ac, bc, 1), interpolate(aw, bw, 2)]
  }
  return [profile[profile.length - 1][1], profile[profile.length - 1][2]]
}

// 塗装は横断勾配に沿わせ、舗装面のすぐ上に置く。斜線は短い面に分ける。
export const createAerialMedianGeometry = (points: readonly RoadPoint[]) => {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const vertex = (station: number, offset: number, color: readonly number[]) => {
    const p = getRoadRenderPointAtDistance(station, points), n = getRoadCorridorNormalAtDistance(points, station)
    positions.push(p.x + n.x * offset,
      p.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(offset, station) + 0.004,
      p.z + n.z * offset)
    colors.push(...color)
  }
  const quad = (a: readonly [number, number], b: readonly [number, number],
    c: readonly [number, number], d: readonly [number, number], color: readonly number[]) => {
    const first = positions.length / 3
    vertex(a[0], a[1], color); vertex(b[0], b[1], color)
    vertex(c[0], c[1], color); vertex(d[0], d[1], color)
    indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
  }
  // Three.js の材質色と同じ線形色空間の値。
  const yellow = [0.67, 0.29, 0.085], white = [0.73, 0.70, 0.60]
  const from = AERIAL_MEDIAN_PROFILE[0][0], to = AERIAL_MEDIAN_PROFILE[AERIAL_MEDIAN_PROFILE.length - 1][0]
  const border = (s: number, side: number, edge: number): readonly [number, number] => {
    const [center, width] = getAerialMedianAt(s)
    return [s, center + side * Math.max(0, width / 2 + edge * 0.07)]
  }
  for (let s = from; s < to; s += 0.25) {
    const end = Math.min(s + 0.25, to)
    for (const side of [-1, 1]) {
      quad(border(s, side, -1), border(end, side, -1), border(s, side, 1), border(end, side, 1), yellow)
    }
  }
  // 白い斜線の間隔と向きは画像からの概算。
  for (let s = from + 5; s < to - 3; s += 1.8) {
    if (getAerialMedianAt(s)[1] < 0.65 || getAerialMedianAt(s + 1.0)[1] < 0.65) continue
    const edge = (t: number, ds: number): readonly [number, number] => {
      const station = s + t + ds
      const [center, width] = getAerialMedianAt(station)
      const offset = center + (1 - 2 * t) * (width / 2 - 0.12)
      return [station, Math.max(-getRoadSurfaceWidthAtDistance(station) / 2 + 0.2,
        Math.min(getRoadSurfaceWidthAtDistance(station) / 2 - 0.2, offset))]
    }
    for (let part = 0; part < 4; part++) {
      const a = part / 4, b = (part + 1) / 4
      quad(edge(a, -0.09), edge(b, -0.09), edge(a, 0.09), edge(b, 0.09), white)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
