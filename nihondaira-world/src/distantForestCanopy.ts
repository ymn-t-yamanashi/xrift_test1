import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { getForestLandUseCoverage } from './landUseTint'
import { getVegetationForestCoverage } from './vegetationGroundTint'
import { getVegetationCanopyAppearance } from './vegetationGroundTint'
import { getRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
import { getTerrainPlacementGrid } from './terrainPlacement'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'
import type { RoadPoint } from './route'

const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}
const hash = (x: number, z: number) => {
  let n = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const noise = (x: number, z: number, scale: number) => {
  const u = x / scale, v = z / scale, i = Math.floor(u), j = Math.floor(v)
  const a = smooth(u - i), b = smooth(v - j)
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b)
    + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
}

export const getDistantForestCoverage = (x: number, z: number) =>
  getVegetationForestCoverage(x, z, getForestLandUseCoverage(x, z))

// 遠景の森林区分に、地表と連続する推定林冠を重ねる。
export function* createDistantForestCanopySteps(
  surface: BufferGeometry, points: readonly RoadPoint[], subdivisions = 4, adaptive = false, roadClearance = 300,
): Generator<void, BufferGeometry, undefined> {
  if (!Number.isInteger(subdivisions) || subdivisions < 1 || subdivisions > 4)
    throw new RangeError('林冠の分割数が不正です')
  if (adaptive && subdivisions !== 4) throw new RangeError('可変分割には4分割が必要です')
  if (!Number.isFinite(roadClearance) || roadClearance < 0 || roadClearance > 2200) throw new RangeError('林冠の道路距離が不正です')
  const p = surface.getAttribute('position'), faces = surface.getIndex()
  if (!p || !faces) throw new Error('林冠には地形の三角面が必要です')
  const route = getRouteSegmentIndex(points), grid = getTerrainPlacementGrid(points)
  const east = grid.minX + grid.cellsX * grid.stepX, south = grid.minZ + grid.cellsZ * grid.stepZ
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = []
  const vertices = new Map<string, { index: number; active: boolean }>()
  const base = new Color('#49643a')
  const rawHeight = (x: number, z: number, appearance = getVegetationCanopyAppearance(x, z)) => {
    const distance = getNearestRouteProjection(x, z, points, route).nearestDistance
    const crown = (noise(x, z, 8) - 0.5) * 3.6 * appearance[3]
    return (7.6 + crown + (noise(x + 51, z - 83, 23) - 0.5) * 2)
      * smooth((getDistantForestCoverage(x, z) - 0.55) / 0.35)
      * smooth((distance - roadClearance) / 100) * (1 - smooth((distance - 1900) / 400))
  }
  // 地形の接続線では両側の林冠を同じ5m格子の高さへ合わせる。
  const seamHeight = (x: number, z: number, height: number) => {
    const sides = [
      { x: grid.minX, z: Math.max(grid.minZ, Math.min(south, z)), vertical: true },
      { x: east, z: Math.max(grid.minZ, Math.min(south, z)), vertical: true },
      { x: Math.max(grid.minX, Math.min(east, x)), z: grid.minZ, vertical: false },
      { x: Math.max(grid.minX, Math.min(east, x)), z: south, vertical: false },
    ]
    let side = sides[0], distance = Math.hypot(x - side.x, z - side.z)
    for (const candidate of sides.slice(1)) {
      const d = Math.hypot(x - candidate.x, z - candidate.z)
      if (d < distance) { side = candidate; distance = d }
    }
    if (distance >= 8) return height
    const coordinate = side.vertical ? (side.z - grid.minZ) / grid.stepZ : (side.x - grid.minX) / grid.stepX
    const lower = Math.floor(coordinate), fraction = coordinate - lower
    const at = (i: number) => side.vertical
      ? rawHeight(side.x, grid.minZ + i * grid.stepZ)
      : rawHeight(grid.minX + i * grid.stepX, side.z)
    const boundary = at(lower) * (1 - fraction) + at(lower + 1) * fraction
    return boundary + (height - boundary) * smooth(distance / 8)
  }
  const vertex = (x: number, y: number, z: number, sampledHeight?: number) => {
    const key = `${Math.round(x * 1000)}:${Math.round(y * 1000)}:${Math.round(z * 1000)}`
    const cached = vertices.get(key)
    if (cached) return cached
    const crown = noise(x, z, 8), broad = noise(x + 51, z - 83, 23)
    const appearance = getVegetationCanopyAppearance(x, z)
    const height = sampledHeight ?? seamHeight(x, z, rawHeight(x, z, appearance)) * smooth((y + 70) / 5)
    const index = positions.length / 3
    positions.push(x, y + height + 0.025, z)
    const shade = 0.75 + crown * 0.22 + broad * 0.14
    colors.push(base.r * shade * appearance[0], base.g * shade * appearance[1], base.b * shade * appearance[2])
    uv.push(x / 40, z / 40)
    const result = { index, active: height > 0.015 }
    vertices.set(key, result)
    return result
  }
  const triangle = (a: ReturnType<typeof vertex>, b: ReturnType<typeof vertex>, c: ReturnType<typeof vertex>) => {
    if (a.active || b.active || c.active) indices.push(a.index, b.index, c.index)
  }
  // 分割しない林冠では、使われない頂点と三角形ごとの作業配列を作らない。
  const sampled = subdivisions === 1 ? new Float64Array(p.count).fill(NaN) : null
  const heightAt = (i: number) => {
    let height = sampled![i]
    if (Number.isNaN(height)) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      height = seamHeight(x, z, rawHeight(x, z)) * smooth((y + 70) / 5)
      sampled![i] = height
    }
    return height
  }
  const sourceVertex = (i: number) => vertex(p.getX(i), p.getY(i), p.getZ(i), heightAt(i))
  for (let i = 0; i < faces.count; i += 3) {
    try {
    const a = faces.getX(i), b = faces.getX(i + 1), c = faces.getX(i + 2)
    const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a)
    const bx = p.getX(b), by = p.getY(b), bz = p.getZ(b)
    const cx = p.getX(c), cy = p.getY(c), cz = p.getZ(c)
    // 地形の側面や裏面には林冠を生成しない。
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) <= 0.00001) continue
    const mx = (ax + bx + cx) / 3, mz = (az + bz + cz) / 3
    const radius = Math.max(Math.hypot(ax - mx, az - mz), Math.hypot(bx - mx, bz - mz), Math.hypot(cx - mx, cz - mz))
    if (Math.max(getDistantForestCoverage(mx, mz), getDistantForestCoverage(ax, az),
      getDistantForestCoverage(bx, bz), getDistantForestCoverage(cx, cz)) < 0.35) continue
    const distance = getNearestRouteProjection(mx, mz, points, route).nearestDistance
    if (distance + radius < roadClearance || distance - radius > 2300) continue
    if (sampled) {
      if (Math.max(heightAt(a), heightAt(b), heightAt(c)) > 0.015)
        triangle(sourceVertex(a), sourceVertex(b), sourceVertex(c))
      continue
    }
    const at = (u: number, v: number) => vertex(ax * (1 - u - v) + bx * u + cx * v,
      ay * (1 - u - v) + by * u + cy * v, az * (1 - u - v) + bz * u + cz * v)
    // 道路周辺と地形の接続線は細かく保つ。共有辺は中点の座標で同じ分割数を選ぶ。
    const edgeDivisions = (x: number, z: number) => {
      if (!adaptive) return subdivisions
      const east = grid.minX + grid.cellsX * grid.stepX, south = grid.minZ + grid.cellsZ * grid.stepZ
      const seam = Math.min(Math.abs(x - grid.minX), Math.abs(x - east), Math.abs(z - grid.minZ), Math.abs(z - south))
      return seam < 60 || getNearestRouteProjection(x, z, points, route).nearestDistance < 750 ? 4 : 2
    }
    const divisions = [edgeDivisions((ax + bx) / 2, (az + bz) / 2),
      edgeDivisions((bx + cx) / 2, (bz + cz) / 2), edgeDivisions((cx + ax) / 2, (cz + az) / 2)]
    if (divisions.some(n => n !== divisions[0])) {
      // 分割数が異なる辺の間は中心から結び、隣の三角形との隙間を防ぐ。
      const corners = [[0, 0], [1, 0], [0, 1]]
      const perimeter = divisions.flatMap((n, edge) => Array.from({ length: n }, (_, j) => {
        const a = corners[edge], b = corners[(edge + 1) % 3], t = j / n
        return at(a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t)
      }))
      const center = at(1 / 3, 1 / 3)
      for (let j = 0; j < perimeter.length; j++) triangle(center, perimeter[j], perimeter[(j + 1) % perimeter.length])
      continue
    }
    const count = divisions[0]
    const rows: ReturnType<typeof vertex>[][] = []
    for (let u = 0; u <= count; u++) {
      const row: ReturnType<typeof vertex>[] = []
      for (let v = 0; v <= count - u; v++) row.push(at(u / count, v / count))
      rows.push(row)
    }
    for (let u = 0; u < count; u++) for (let v = 0; v < count - u; v++) {
      triangle(rows[u][v], rows[u + 1][v], rows[u][v + 1])
      if (v < count - u - 1) triangle(rows[u + 1][v], rows[u + 1][v + 1], rows[u][v + 1])
    }
    } finally {
      if ((i / 3 + 1) % 16 === 0) yield
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export const createDistantForestCanopy = (
  surface: BufferGeometry, points: readonly RoadPoint[], subdivisions = 4, adaptive = false, roadClearance = 300,
) => finishIncrementalBuild(createDistantForestCanopySteps(surface, points, subdivisions, adaptive, roadClearance))

export const createDistantForestCanopyInSlices = (
  surface: BufferGeometry, points: readonly RoadPoint[], subdivisions = 4, adaptive = false, roadClearance = 300,
  options: { maxSliceMs?: number; signal?: AbortSignal } = {},
) => runIncrementalBuild(createDistantForestCanopySteps(surface, points, subdivisions, adaptive, roadClearance), options)
