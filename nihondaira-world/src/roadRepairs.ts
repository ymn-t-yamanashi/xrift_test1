import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance, getRoadWidthAtDistance } from './constants'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'
import { TUNNEL } from './route'

type Point2 = readonly [number, number]
type RepairFace = { outline: Point2[]; tone: number; roughnessScale: number; bounds: readonly [number, number, number, number] }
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
const face = (points: Point2[], tone: number, roughnessScale = 1.08): RepairFace => {
  const outline = area(points) < 0 ? points.slice().reverse() : points
  return { outline, tone, roughnessScale, bounds: [
    Math.min(...outline.map(p => p[0])), Math.min(...outline.map(p => p[1])),
    Math.max(...outline.map(p => p[0])), Math.max(...outline.map(p => p[1])),
  ] }
}

// 各辺を内側へ平行移動し、補修目地の幅をメートル単位で保つ。
const insetOutline = (outline: readonly Point2[], offsets: readonly number[]): Point2[] =>
  outline.map((p, i) => {
    const normal = (a: Point2, b: Point2): Point2 => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length]
    }
    const previous = (i + outline.length - 1) % outline.length
    const a = normal(outline[previous], p), b = normal(p, outline[(i + 1) % outline.length])
    const determinant = a[0] * b[1] - a[1] * b[0]
    return [p[0] + (offsets[previous] * b[1] - a[1] * offsets[i]) / determinant,
      p[1] + (a[0] * offsets[i] - offsets[previous] * b[0]) / determinant]
  })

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
    const lane = next() < 0.5 ? 2 : 6
    const transverse = next() < 0.30
    const x = lane + (next() - 0.5) * (transverse ? 0.35 : 1.2)
    const w = transverse ? 1.05 + next() * 0.45 : 0.55 + next() * 0.40
    const l = transverse ? 0.65 + next() * 0.65 : 0.95 + next() * 1.8
    const skew = (next() - 0.5) * 0.2
    const cutX = Array.from({ length: 4 }, () => 0.08 + next() * Math.min(0.16, w * 0.18))
    const cutS = Array.from({ length: 4 }, () => 0.08 + next() * Math.min(0.22, l * 0.17))
    const shape: Point2[] = [
      [x - w / 2 + cutX[0], station - l / 2],
      [x + w / 2 - cutX[1], station - l / 2],
      [x + w / 2, station - l / 2 + cutS[1]],
      [x + w / 2, station + l / 2 - cutS[2]],
      [x + w / 2 - cutX[2], station + l / 2],
      [x - w / 2 + cutX[3], station + l / 2],
      [x - w / 2, station + l / 2 - cutS[3]],
      [x - w / 2, station - l / 2 + cutS[0]],
    ].map(([a, b]) => [a + skew * ((b - station) / l + 0.5), b] as Point2)
    const seamWidth = 0.018 + next() * 0.012
    const seamWidths = shape.map(() => seamWidth)
    const seam = insetOutline(shape, seamWidths)
    const innerWidth = seamWidth + 0.018 + next() * 0.012
    const inner = insetOutline(shape, shape.map(() => innerWidth))
    // 封止目地と補修材の縁を別々の面にし、重なりを避ける。
    faces.push(face(inner, 0.87 + next() * 0.07, 0.88))
    for (let i = 0; i < shape.length; i++) {
      const j = (i + 1) % shape.length
      faces.push(face([shape[i], shape[j], seam[j], seam[i]], 0.77 + next() * 0.06, 0.76))
      faces.push(face([seam[i], seam[j], inner[j], inner[i]], 0.80 + next() * 0.06, 0.88))
    }
    let [cx, cs] = shape[4]
    const laneCenter = x < 4 ? 2 : 6
    const direction = Math.abs(x - laneCenter) > 0.35 ? Math.sign(laneCenter - x) : next() < 0.5 ? -1 : 1
    for (let k = 0; k < 5; k++) {
      const dx = direction * (0.025 + next() * 0.095), ds = 0.10 + next() * 0.22
      crack(cx, cs, dx, ds, 0.012 + next() * 0.012, 0.72 + next() * 0.08)
      if (k === 2) crack(cx, cs, -dx * 1.5, ds * 0.7, 0.012, 0.76)
      cx += dx; cs += ds
    }
  }
  return faces
}

// 車輪の通過による亀甲状のひびを局所的に推定する。各セルの内側に目地を作る。
export const createRoadFatigueCrackFaces = (occupied: readonly RepairFace['bounds'][] = []): RepairFace[][] => {
  const next = random(731905), clusters: RepairFace[][] = [], used = [...occupied]
  const overlaps = (a: RepairFace['bounds'], b: RepairFace['bounds']) =>
    a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]
  const excluded = (station: number) => station > 4150 && station < 4480 || station > 5520 && station < 5880
    || station > TUNNEL.fromMeters - 40 && station < TUNNEL.toMeters + 40
  for (let station = 2540; station < 6240; station += 250 + next() * 300) {
    if (excluded(station)) continue
    for (let attempt = 0; attempt < 8; attempt++) {
      const centerS = station + (next() - 0.5) * 48
      if (excluded(centerS - 2) || excluded(centerS + 2)) continue
      const centerX = 4 + (next() < 0.5 ? -1 : 1) * (1.65 + next() * 0.45)
      const columns = 3, rows = 4 + Math.floor(next() * 2)
      const width = 0.65 + next() * 0.35, length = 1.25 + next() * 1.0
      const nodes: Point2[][] = Array.from({ length: rows + 1 }, (_, row) =>
        Array.from({ length: columns + 1 }, (_, col): Point2 => [
          centerX + (col / columns - 0.5) * width + (next() - 0.5) * width / columns * 0.48,
          centerS + (row / rows - 0.5) * length + (next() - 0.5) * length / rows * 0.48,
        ]))
      const all = nodes.flat()
      const bounds: RepairFace['bounds'] = [Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[1])),
        Math.max(...all.map(p => p[0])), Math.max(...all.map(p => p[1]))]
      const clear = all.every(([x, s]) => {
        const edge = 4 - (getRoadWidthAtDistance(s) / 2 - 0.25) / getRoadSurfaceWidthAtDistance(s) * 8
        return x > edge && x < 8 - edge && Math.abs(x - 4) > 0.35
      })
      if (!clear || used.some(b => overlaps(bounds, b))) continue
      const faces: RepairFace[] = []
      for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
        const cell = [nodes[row][col], nodes[row][col + 1], nodes[row + 1][col + 1], nodes[row + 1][col]]
        const border = [row === 0, col === columns - 1, row === rows - 1, col === 0]
          .flatMap((outer, i) => outer ? [[cell[i], cell[(i + 1) % 4]]] : [])
        // 一部のセルを斜めに分け、分岐を不規則にする。
        const pieces = next() < 0.28 ? (next() < 0.5
          ? [[cell[0], cell[1], cell[2]], [cell[0], cell[2], cell[3]]]
          : [[cell[0], cell[1], cell[3]], [cell[1], cell[2], cell[3]]]) : [cell]
        for (const piece of pieces) {
          const inner = insetOutline(piece, piece.map(() => 0.008 + next() * 0.006))
          for (let edge = 0; edge < piece.length; edge++) {
            const end = (edge + 1) % piece.length, a = piece[edge], b = piece[end]
            // 外周を閉じず、隣接セルの目地だけを残す。
            if (border.some(([u, v]) => (a === u && b === v) || (a === v && b === u))) continue
            faces.push(face([a, b, inner[end], inner[edge]], 0.55 + next() * 0.11))
          }
        }
      }
      clusters.push(faces); used.push(bounds)
      break
    }
  }
  return clusters
}

// ひびは車線内に配置し、中心線・外側線と既存の補修面を避ける。
// 位置と形状は舗装の経年表現用の推定値。
export const createRoadCrackFaces = (repairs: readonly RepairFace[] = []): RepairFace[] => {
  const next = random(418703)
  const result: RepairFace[] = []
  const occupied = repairs.map(f => f.bounds)
  const overlaps = (a: RepairFace['bounds'], b: RepairFace['bounds']) =>
    a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]
  const ribbon = (path: Point2[], widths: number[], tone: number): { faces: RepairFace[]; edges: [Point2, Point2][] } => {
    const direction = (a: Point2, b: Point2): Point2 => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
    }
    const edges = path.map((p, i): [Point2, Point2] => {
      const before = direction(path[Math.max(0, i - 1)], path[i === 0 ? 1 : i])
      const after = direction(path[i === path.length - 1 ? i - 1 : i], path[Math.min(path.length - 1, i + 1)])
      const nx = -before[1] - after[1], ny = before[0] + after[0]
      const length = Math.hypot(nx, ny) || 1
      const ux = nx / length, uy = ny / length
      const scale = widths[i] / 2 / Math.max(0.7, ux * -after[1] + uy * after[0])
      return [[p[0] + ux * scale, p[1] + uy * scale], [p[0] - ux * scale, p[1] - uy * scale]]
    })
    const faces: RepairFace[] = []
    for (let i = 0; i + 1 < edges.length; i++) {
      const [a, b] = edges[i], [c, d] = edges[i + 1]
      const outline = widths[i] === 0 ? [a, c, d] : widths[i + 1] === 0 ? [a, b, c] : [a, b, d, c]
      faces.push(face(outline, tone))
    }
    return { faces, edges }
  }
  for (let station = 220 + next() * 65; station < 6570; station += 48 + next() * 90) {
    if (station > 4180 && station < 4460 || station > TUNNEL.fromMeters - 35 && station < TUNNEL.toMeters + 35) continue
    const side = next() < 0.5 ? -1 : 1
    const transverse = next() < 0.28
    const center = 4 + side * (1.55 + next() * 0.45)
    const length = transverse ? 0.9 + next() * 0.8 : 1.3 + next() * 2.4
    const steps = transverse ? 6 : 8
    const path: Point2[] = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, jitter = (next() - 0.5) * 0.10
      path.push(transverse
        ? [center + (t - 0.5) * length, station + (t - 0.5) * (0.3 + length * 0.12) + jitter]
        : [center + Math.sin(t * Math.PI * 1.4) * 0.12 + jitter, station + t * length])
    }
    const width = 0.018 + next() * 0.018
    const widths = path.map((_, i) => width * (i === 0 || i === steps ? 0.12 : 0.65 + next() * 0.55))
    const main = ribbon(path, widths, 0.53 + next() * 0.14)
    const feature = [...main.faces]
    if (next() < 0.72) {
      const k = 2 + Math.floor(next() * (steps - 3))
      const edge = main.edges[k][next() < 0.5 ? 0 : 1]
      const p = path[k], dx = edge[0] - p[0], ds = edge[1] - p[1]
      const magnitude = Math.hypot(dx, ds) || 1
      const nx = dx / magnitude, ns = ds / magnitude
      const branchLength = 0.28 + next() * 0.52
      const branch: Point2[] = [edge]
      for (let j = 1; j <= 3; j++) {
        const t = j / 3
        branch.push([edge[0] + nx * branchLength * t + (transverse ? 0.07 : 0.20) * t,
          edge[1] + ns * branchLength * t + (transverse ? 0.20 : 0.07) * t])
      }
      feature.push(...ribbon(branch, [0, width * 0.55, width * 0.4, 0], 0.60 + next() * 0.1).faces)
    }
    const bounds: RepairFace['bounds'] = [
      Math.min(...feature.map(f => f.bounds[0])), Math.min(...feature.map(f => f.bounds[1])),
      Math.max(...feature.map(f => f.bounds[2])), Math.max(...feature.map(f => f.bounds[3])),
    ]
    const clear = feature.every(f => f.outline.every(([x, s]) => {
      const edge = 4 - (getRoadWidthAtDistance(s) / 2 - 0.25) / getRoadSurfaceWidthAtDistance(s) * 8
      return side < 0 ? x > edge && x < 3.65 : x < 8 - edge && x > 4.35
    }))
    if (!clear || occupied.some(b => overlaps(bounds, b))) continue
    result.push(...feature)
    occupied.push(bounds)
  }
  result.push(...createRoadFatigueCrackFaces(occupied).flat())
  return result
}

export const createRoadSurfaceDamageFaces = () => {
  const repairs = createRoadRepairFaces()
  return [...repairs, ...createRoadCrackFaces(repairs)]
}

const interpolate = (a: Vertex, b: Vertex, t: number): Vertex => {
  const lerp = (x: number[], y: number[]) => x.map((v, i) => v + (y[i] - v) * t)
  const q = lerp([...a.q], [...b.q])
  return { p: lerp(a.p, b.p), n: lerp(a.n, b.n), uv: lerp(a.uv, b.uv),
    color: lerp(a.color, b.color), q: [q[0], q[1]] }
}

// 道路の各三角形を補修輪郭で切り、元の面上で位置・法線・UVを補間する。
export function* createRoadRepairGeometrySteps(
  road: BufferGeometry, faces = createRoadSurfaceDamageFaces(),
): Generator<void, BufferGeometry, undefined> {
  const position = road.getAttribute('position'), normal = road.getAttribute('normal')
  const uv = road.getAttribute('uv'), color = road.getAttribute('color'), index = road.getIndex()
  if (!index || !position || !normal || !uv || !color) throw new Error('道路の頂点属性が不足しています')
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = [], roughness: number[] = []
  const vertex = (i: number): Vertex => ({
    p: [position.getX(i), position.getY(i), position.getZ(i)],
    n: [normal.getX(i), normal.getY(i), normal.getZ(i)],
    uv: [uv.getX(i), uv.getY(i)], q: [uv.getX(i) * 8, uv.getY(i) * 12],
    color: [color.getX(i), color.getY(i), color.getZ(i)],
  })
  const asphalt = road.groups[0]
  if (!asphalt || asphalt.materialIndex !== 0) throw new Error('道路の舗装面グループがありません')
  const binSize = 10
  const bins = new Map<number, RepairFace[]>()
  for (const f of faces) {
    for (let bin = Math.floor(f.bounds[1] / binSize); bin <= Math.floor(f.bounds[3] / binSize); bin++) {
      const entries = bins.get(bin) ?? []
      entries.push(f)
      bins.set(bin, entries)
    }
  }
  let triangleCount = 0
  for (let i = asphalt.start; i < asphalt.start + asphalt.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const xs = ids.map(k => uv.getX(k) * 8), ys = ids.map(k => uv.getY(k) * 12)
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
    const firstBin = Math.floor(minY / binSize), lastBin = Math.floor(maxY / binSize)
    const firstEntries = bins.get(firstBin)
    if (firstBin === lastBin && !firstEntries) continue
    const nearby = firstBin === lastBin ? firstEntries! : [...new Set(
      Array.from({ length: lastBin - firstBin + 1 }, (_, j) => bins.get(firstBin + j) ?? []).flat(),
    )]
    const candidates = nearby.filter(({ bounds: b }) => maxX >= b[0] && minX <= b[2] && maxY >= b[1] && minY <= b[3])
    if (!candidates.length) continue
    const triangle = ids.map(vertex)
    for (const { outline, tone, roughnessScale } of candidates) {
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
          roughness.push(roughnessScale)
        }
      }
    }
    if ((++triangleCount & 15) === 0) yield
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('damageRoughness', new Float32BufferAttribute(roughness, 1))
  return geometry
}

export const createRoadRepairGeometry = (road: BufferGeometry, faces = createRoadSurfaceDamageFaces()) =>
  finishIncrementalBuild(createRoadRepairGeometrySteps(road, faces))

export const createRoadRepairGeometryInSlices = (
  road: BufferGeometry, options: { maxSliceMs?: number; signal?: AbortSignal } = {},
) => runIncrementalBuild(createRoadRepairGeometrySteps(road), options)
