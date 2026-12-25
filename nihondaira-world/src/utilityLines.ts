import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import { PREVIOUS_ROUTE_START_OFFSET_METERS, type RoadPoint } from './route'

export const UTILITY_POLE_HEIGHT = 8.2
export const UTILITY_WIRE_RADIUS = 0.024
export const UTILITY_WIRE_SEGMENTS = 8
const WIRE_HEIGHT = 8.1
const POLE_START = PREVIOUS_ROUTE_START_OFFSET_METERS + 100
const POLE_END = PREVIOUS_ROUTE_START_OFFSET_METERS + 2100
const POLE_SPACING_METERS = (POLE_END - POLE_START) / 45
const ROUTE_WINDOW_POLE_MARGIN_METERS = POLE_SPACING_METERS + 6
type Point3 = [number, number, number]

export interface UtilityPole {
  distance: number
  height: number
  base: Point3
  heading: number
  leftTop: Point3
  rightTop: Point3
}

export interface UtilitySpan {
  from: UtilityPole
  to: UtilityPole
  sag: number
}

// 電柱の位置と間隔は景観用の推定。地表高さを参照して根元を埋める。
export const createUtilityLayout = (points: readonly RoadPoint[], groundHeight: (x: number, z: number) => number,
  routeWindowMeters?: readonly [startMeters: number, endMeters: number]) => {
  const poles: UtilityPole[] = []
  const spanCount = 45
  if (points.length < 2) return { poles, spans: [] as UtilitySpan[] }
  const routeStart = routeWindowMeters?.[0] ?? points[0].distanceMeters
  const routeEnd = routeWindowMeters?.[1] ?? points[points.length - 1].distanceMeters
  if (!Number.isFinite(routeStart) || !Number.isFinite(routeEnd) || routeStart > routeEnd)
    throw new RangeError('電柱の表示駅程範囲が不正です')
  for (let i = 0; i <= spanCount; i += 1) {
    const distance = POLE_START + (POLE_END - POLE_START) * i / spanCount
      + (i === 0 || i === spanCount ? 0 : Math.sin(i * 1.73) * 3)
    if (distance < routeStart - ROUTE_WINDOW_POLE_MARGIN_METERS
      || distance > routeEnd + ROUTE_WINDOW_POLE_MARGIN_METERS) continue
    const frame = getRoadRenderPointAtDistance(distance, points)
    const nx = -Math.cos(frame.heading), nz = Math.sin(frame.heading)
    const offset = getRoadSurfaceWidthAtDistance(distance) / 2 + 3.2
    const x = frame.x + nx * offset, z = frame.z + nz * offset
    const base: Point3 = [x, groundHeight(x, z) - 0.3, z]
    const top = (side: number): Point3 => [x + nx * 0.7 * side, base[1] + WIRE_HEIGHT, z + nz * 0.7 * side]
    poles.push({ distance, height: UTILITY_POLE_HEIGHT, base, heading: frame.heading, leftTop: top(1), rightTop: top(-1) })
  }
  const spans = poles.slice(1).map((to, i): UtilitySpan => {
    const from = poles[i]
    const length = Math.hypot(to.base[0] - from.base[0], to.base[2] - from.base[2])
    return { from, to, sag: Math.min(1.25, length * 0.019) }
  })
  // 斜面が電線に近づく区間では両端の電柱を延長する。
  const raisePole = (pole: UtilityPole, lift: number) => {
    pole.height += lift
    pole.leftTop[1] += lift
    pole.rightTop[1] += lift
  }
  for (const span of spans) {
    let lift = 0
    for (const side of ['leftTop', 'rightTop'] as const) for (let i = 0; i <= 32; i++) {
      const [x, y, z] = getUtilityWirePoint(span, side, i / 32)
      lift = Math.max(lift, 5.5 - (y - groundHeight(x, z)))
    }
    if (lift > 0) { raisePole(span.from, lift); raisePole(span.to, lift) }
  }
  return { poles, spans }
}

// 支点間のたるみを放物線で近似する。
export const getUtilityWirePoint = (span: UtilitySpan, side: 'leftTop' | 'rightTop', t: number): Point3 => {
  const a = span.from[side], b = span.to[side]
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * span.sag * t * (1 - t),
    a[2] + (b[2] - a[2]) * t]
}

// 枝と電線が重なる樹木や、電柱に接する樹木を除く。
export const isTreeClearOfUtilityLines = (
  x: number, ground: number, z: number, scale: number, layout: ReturnType<typeof createUtilityLayout>,
  horizontalScale = scale, verticalScale = scale, minimumVerticalScale = verticalScale,
) => {
  const radius = horizontalScale * 1.2 + 0.35
  const crownBottom = ground + minimumVerticalScale * 0.9, crownTop = ground + verticalScale * 4.2
  for (const pole of layout.poles) {
    if (Math.hypot(x - pole.base[0], z - pole.base[2]) < radius
      && crownBottom < pole.base[1] + pole.height && crownTop > pole.base[1]) return false
  }
  for (const span of layout.spans) for (const side of ['leftTop', 'rightTop'] as const) {
    const a = span.from[side], b = span.to[side]
    if (x < Math.min(a[0], b[0]) - radius || x > Math.max(a[0], b[0]) + radius
      || z < Math.min(a[2], b[2]) - radius || z > Math.max(a[2], b[2]) + radius) continue
    const dx = b[0] - a[0], dz = b[2] - a[2]
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)))
    const [wx, wy, wz] = getUtilityWirePoint(span, side, t)
    if (Math.hypot(x - wx, z - wz) < radius && wy >= crownBottom && wy <= crownTop) return false
  }
  return true
}

export const createUtilityWireGeometry = (spans: readonly UtilitySpan[]) => {
  const positions: number[] = [], indices: number[] = []
  const sides = 5
  const tangent = new Vector3(), across = new Vector3(), up = new Vector3()
  for (const span of spans) for (const side of ['leftTop', 'rightTop'] as const) {
    const a = span.from[side], b = span.to[side]
    const first = positions.length / 3
    for (let segment = 0; segment <= UTILITY_WIRE_SEGMENTS; segment += 1) {
      const t = segment / UTILITY_WIRE_SEGMENTS
      const [x, y, z] = getUtilityWirePoint(span, side, t)
      tangent.set(b[0] - a[0], b[1] - a[1] - 4 * span.sag * (1 - 2 * t), b[2] - a[2]).normalize()
      across.set(-tangent.z, 0, tangent.x).normalize()
      up.crossVectors(tangent, across).normalize()
      for (let ring = 0; ring < sides; ring += 1) {
        const angle = ring / sides * Math.PI * 2
        const c = Math.cos(angle) * UTILITY_WIRE_RADIUS, s = Math.sin(angle) * UTILITY_WIRE_RADIUS
        positions.push(x + across.x * c + up.x * s, y + up.y * s, z + across.z * c + up.z * s)
      }
    }
    for (let segment = 0; segment < UTILITY_WIRE_SEGMENTS; segment += 1) for (let ring = 0; ring < sides; ring += 1) {
      const a = first + segment * sides + ring, next = first + segment * sides + (ring + 1) % sides
      indices.push(a, next, a + sides, next, next + sides, a + sides)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
