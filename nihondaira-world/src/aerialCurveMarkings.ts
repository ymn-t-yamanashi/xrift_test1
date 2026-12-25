import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { AERIAL_CURVE_MARKINGS, AERIAL_RED_CURVE_MARKINGS, AERIAL_YELLOW_CURVE_MARKINGS } from './aerialCurveMarkingsData'
import { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import { ROAD_CENTERLINE_POINTS, type RoadPoint } from './route'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { routeWindowContainsRange } from './routeStreaming'

type Pair = readonly [number, number]

// オルソ画像の座標系は元の中心線を基準にする。
export const getAerialCurveMarkingPosition = (station: number, offset: number) => {
  const p = getRoadRenderPointAtDistance(station, ROAD_CENTERLINE_POINTS)
  const a = getRoadRenderPointAtDistance(station - 0.5, ROAD_CENTERLINE_POINTS)
  const b = getRoadRenderPointAtDistance(station + 0.5, ROAD_CENTERLINE_POINTS)
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
  return { x: p.x - (b.z - a.z) / length * offset, z: p.z + (b.x - a.x) / length * offset }
}

export const createAerialCurveMarkingGeometry = (points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const append = ([s, offset]: Pair, color: Color, lift: number, opacity: number) => {
    const { x, z } = getAerialCurveMarkingPosition(s, offset)
    const projection = getNearestRouteProjection(x, z, points, index)
    const frame = getRoadRenderPointAtDistance(projection.nearestDistanceMeters, points)
    positions.push(x, frame.y + ROAD_SURFACE_Y_OFFSET_METERS
      + getRoadCrossfallHeight(projection.signedLateralDistance, projection.nearestDistanceMeters) + lift, z)
    const wear = 0.97 + 0.018 * Math.sin(s * 5.7 + offset * 8.1)
      + 0.012 * Math.sin(s * 11.3 - offset * 4.7)
    colors.push(color.r * wear, color.g * wear, color.b * wear, opacity)
  }
  const ribbon = (path: readonly Pair[], width: number, color: Color, lift: number, opacity = 1) => {
    const normals = path.slice(1).map(([s, o], i) => {
      const ds = s - path[i][0], dO = o - path[i][1], length = Math.hypot(ds, dO)
      return [-dO / length, ds / length] as Pair
    })
    const joint = (i: number): Pair => {
      if (i === 0) return normals[0]
      if (i === path.length - 1) return normals[i - 1]
      const a = normals[i - 1], b = normals[i], x = a[0] + b[0], y = a[1] + b[1]
      const length = Math.hypot(x, y) || 1, nx = x / length, ny = y / length
      const scale = 1 / Math.max(0.35, nx * a[0] + ny * a[1])
      return [nx * scale, ny * scale]
    }
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], na = joint(i), nb = joint(i + 1)
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3))
      const edge = (t: number, side: number): Pair => [
        a[0] + (b[0] - a[0]) * t + (na[0] + (nb[0] - na[0]) * t) * width / 2 * side,
        a[1] + (b[1] - a[1]) * t + (na[1] + (nb[1] - na[1]) * t) * width / 2 * side,
      ]
      for (let j = 0; j < steps; j++) {
        const first = positions.length / 3, t = j / steps, next = (j + 1) / steps
        append(edge(t, -1), color, lift, opacity); append(edge(next, -1), color, lift, opacity)
        append(edge(t, 1), color, lift, opacity); append(edge(next, 1), color, lift, opacity)
        indices.push(first, first + 1, first + 2, first + 2, first + 1, first + 3)
      }
    }
  }
  const yellow = new Color('#d4c38d'), red = new Color('#b97b76')
  const containsMark = (station: number, direction: number, depth: number) => {
    const end = station + direction * depth
    return routeWindowContainsRange(points, Math.min(station, end), Math.max(station, end), 5)
  }
  for (const { side, direction, marks } of AERIAL_CURVE_MARKINGS) for (const [s, shift, depth, width] of marks) {
    if (!containsMark(s, direction, depth)) continue
    // 画像上の外端を、モデルの舗装端から余裕を取った範囲に収める。
    const pavedWidth = Math.min(width, 3.05 - side * shift - 0.12)
    const path: Pair[] = [[s, shift + side * 0.12], [s + direction * depth, shift + side * (0.12 + pavedWidth / 2)],
      [s, shift + side * (pavedWidth + 0.12)]]
    // 黄縁を先に描き、その上に赤い帯を重ねる。
    ribbon(path, 0.60, yellow, 0.035)
    ribbon(path, 0.34, red, 0.042)
  }
  const singlePaint = (sections: typeof AERIAL_YELLOW_CURVE_MARKINGS | typeof AERIAL_RED_CURVE_MARKINGS, color: Color, stripeWidth: number, opacity = 1) => {
    for (const { side, direction, marks } of sections) for (const [s, shift, depth, width] of marks) {
      if (!containsMark(s, direction, depth)) continue
      const end = s + direction * depth
      const maxWidth = Math.min(...[s, end].map(station => {
        const { x, z } = getAerialCurveMarkingPosition(station, shift)
        const p = getNearestRouteProjection(x, z, points, index)
        return getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2 - 0.42 - side * p.signedLateralDistance - 0.12
      }))
      const pavedWidth = Math.min(width, maxWidth)
      let inner = shift + side * 0.12
      const innerPoint = getAerialCurveMarkingPosition(s, inner)
      const innerProjection = getNearestRouteProjection(innerPoint.x, innerPoint.z, points, index)
      inner += side * Math.max(0, 0.45 - side * innerProjection.signedLateralDistance)
      const path: Pair[] = [[s, inner], [end, shift + side * (0.12 + pavedWidth / 2)],
        [s, shift + side * (pavedWidth + 0.12)]]
      // 3.52kmの薄い山形は画像上で細い線として見える。
      const faded = sections === AERIAL_RED_CURVE_MARKINGS && s < 4000
      ribbon(path, faded ? 0.28 : stripeWidth, color, 0.04, faded ? 0.55 : opacity)
    }
  }
  singlePaint(AERIAL_YELLOW_CURVE_MARKINGS, new Color('#c9b879'), 0.43)
  singlePaint(AERIAL_RED_CURVE_MARKINGS, new Color('#b97470'), 0.65, 0.72)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 4))
  geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.computeBoundingSphere()
  return geometry
}
