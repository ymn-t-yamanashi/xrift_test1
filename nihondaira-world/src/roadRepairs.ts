import { BufferGeometry, Float32BufferAttribute } from 'three'

type Point2 = readonly [number, number]
type RepairFace = { outline: Point2[]; tone: number; bounds: readonly [number, number, number, number] }
type Vertex = { p: number[]; n: number[]; uv: number[]; color: number[]; q: Point2 }

const random = (seed: number) => {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}
const cross = (a: Point2, b: Point2, p: Point2) =>
  (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
const area = (p: readonly Point2[]) => p.reduce((sum, a, i) => {
  const b = p[(i + 1) % p.length]
  return sum + a[0] * b[1] - a[1] * b[0]
}, 0) / 2
const face = (points: Point2[], tone: number): RepairFace => {
  const outline = area(points) < 0 ? points.slice().reverse() : points
  return { outline, tone, bounds: [
    Math.min(...outline.map(p => p[0])), Math.min(...outline.map(p => p[1])),
    Math.max(...outline.map(p => p[0])), Math.max(...outline.map(p => p[1])),
  ] }
}

// UV横方向を8m幅の概算、縦方向を中心線の駅程に換算して配置する。
// 補修位置・形状は演出用の推定で、実際の補修記録ではない。
export const createRoadRepairFaces = (): RepairFace[] => {
  const next = random(92741)
  const faces: RepairFace[] = []
  const crack = (x: number, s: number, dx: number, ds: number, width: number, tone: number) => {
    const length = Math.hypot(dx, ds)
    if (length < 1e-6) return
    const px = -ds / length * width / 2, ps = dx / length * width / 2
    faces.push(face([[x + px, s + ps], [x + dx + px, s + ds + ps],
      [x + dx - px, s + ds - ps], [x - px, s - ps]], tone))
  }
  for (let station = 2320; station < 6250; station += 170 + next() * 150) {
    if (station > 4200 && station < 4450 || station > 5560 && station < 5840) continue
    const x = (next() < 0.5 ? 1.6 : 5.1) + next() * 1.3
    const w = 0.28 + next() * 0.48, l = 0.65 + next() * 1.45
    const skew = (next() - 0.5) * 0.2
    const corners = Array.from({ length: 4 }, () => 0.05 + next() * 0.12)
    const shape: Point2[] = [
      [x - w / 2 + w * corners[0], station - l / 2],
      [x + w / 2 - w * corners[1], station - l / 2],
      [x + w / 2, station - l / 2 + l * corners[1]],
      [x + w / 2, station + l / 2 - l * corners[2]],
      [x + w / 2 - w * corners[2], station + l / 2],
      [x - w / 2 + w * corners[3], station + l / 2],
      [x - w / 2, station + l / 2 - l * corners[3]],
      [x - w / 2, station - l / 2 + l * corners[0]],
    ].map(([a, b]) => [a + skew * ((b - station) / l + 0.5), b] as Point2)
    const inner: Point2[] = shape.map(([a, b]) => [x + (a - x) * 0.90, station + (b - station) * 0.90])
    // 内側と周縁を重ねずに分割する。
    faces.push(face(inner, 0.87 + next() * 0.07))
    for (let i = 0; i < shape.length; i++) {
      const j = (i + 1) % shape.length
      faces.push(face([shape[i], shape[j], inner[j], inner[i]], 0.78 + next() * 0.06))
    }
    let [cx, cs] = shape[5]
    const laneCenter = x < 4 ? 2 : 6
    const direction = Math.abs(x - laneCenter) > 0.65 ? Math.sign(laneCenter - x) : next() < 0.5 ? -1 : 1
    for (let k = 0; k < 5; k++) {
      const dx = direction * (0.025 + next() * 0.095), ds = 0.10 + next() * 0.22
      crack(cx, cs, dx, ds, 0.012 + next() * 0.012, 0.72 + next() * 0.08)
      if (k === 2) crack(cx, cs, -dx * 1.5, ds * 0.7, 0.012, 0.76)
      cx += dx; cs += ds
    }
  }
  return faces
}

const interpolate = (a: Vertex, b: Vertex, t: number): Vertex => {
  const lerp = (x: number[], y: number[]) => x.map((v, i) => v + (y[i] - v) * t)
  const q = lerp([...a.q], [...b.q])
  return { p: lerp(a.p, b.p), n: lerp(a.n, b.n), uv: lerp(a.uv, b.uv),
    color: lerp(a.color, b.color), q: [q[0], q[1]] }
}

// 道路の各三角形を補修輪郭で切り、元の面上で位置・法線・UVを補間する。
export const createRoadRepairGeometry = (road: BufferGeometry, faces = createRoadRepairFaces()) => {
  const position = road.getAttribute('position'), normal = road.getAttribute('normal')
  const uv = road.getAttribute('uv'), color = road.getAttribute('color'), index = road.getIndex()
  if (!index || !position || !normal || !uv || !color) throw new Error('道路の頂点属性が不足しています')
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = []
  const vertex = (i: number): Vertex => ({
    p: [position.getX(i), position.getY(i), position.getZ(i)],
    n: [normal.getX(i), normal.getY(i), normal.getZ(i)],
    uv: [uv.getX(i), uv.getY(i)], q: [uv.getX(i) * 8, uv.getY(i) * 12],
    color: [color.getX(i), color.getY(i), color.getZ(i)],
  })
  const asphalt = road.groups[0]
  if (!asphalt || asphalt.materialIndex !== 0) throw new Error('道路の舗装面グループがありません')
  for (let i = asphalt.start; i < asphalt.start + asphalt.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const xs = ids.map(k => uv.getX(k) * 8), ys = ids.map(k => uv.getY(k) * 12)
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
    const candidates = faces.filter(({ bounds: b }) => maxX >= b[0] && minX <= b[2] && maxY >= b[1] && minY <= b[3])
    if (!candidates.length) continue
    const triangle = ids.map(vertex)
    for (const { outline, tone } of candidates) {
      let polygon = triangle
      for (let e = 0; e < outline.length && polygon.length; e++) {
        const a = outline[e], b = outline[(e + 1) % outline.length]
        const clipped: Vertex[] = []
        for (let k = 0; k < polygon.length; k++) {
          const current = polygon[k], previous = polygon[(k + polygon.length - 1) % polygon.length]
          const dc = cross(a, b, current.q), dp = cross(a, b, previous.q)
          if ((dc >= 0) !== (dp >= 0)) clipped.push(interpolate(previous, current, dp / (dp - dc)))
          if (dc >= 0) clipped.push(current)
        }
        polygon = clipped
      }
      for (let k = 1; k + 1 < polygon.length; k++) {
        const tri = [polygon[0], polygon[k], polygon[k + 1]]
        if (Math.abs(cross(tri[0].q, tri[1].q, tri[2].q)) < 1e-10) continue
        for (const v of tri) {
          positions.push(...v.p); normals.push(...v.n); uvs.push(...v.uv)
          colors.push(...v.color.map(c => c * tone))
        }
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}
