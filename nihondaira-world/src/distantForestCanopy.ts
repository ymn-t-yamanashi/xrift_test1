import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { getForestLandUseCoverage } from './landUseTint'
import { getVegetationForestCoverage } from './vegetationGroundTint'
import { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
import { getTerrainPlacementGrid } from './terrainPlacement'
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
export const createDistantForestCanopy = (surface: BufferGeometry, points: readonly RoadPoint[], subdivisions = 4) => {
  if (!Number.isInteger(subdivisions) || subdivisions < 1 || subdivisions > 4)
    throw new RangeError('林冠の分割数が不正です')
  const p = surface.getAttribute('position'), faces = surface.getIndex()
  if (!p || !faces) throw new Error('林冠には地形の三角面が必要です')
  const route = createRouteSegmentIndex(points), grid = getTerrainPlacementGrid(points)
  const east = grid.minX + grid.cellsX * grid.stepX, south = grid.minZ + grid.cellsZ * grid.stepZ
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = []
  const vertices = new Map<string, { index: number; active: boolean }>()
  const base = new Color('#49643a')
  const rawHeight = (x: number, z: number) => {
    const distance = getNearestRouteProjection(x, z, points, route).nearestDistance
    return (4.8 + noise(x, z, 8) * 3.6 + noise(x + 51, z - 83, 23) * 2)
      * smooth((getDistantForestCoverage(x, z) - 0.55) / 0.35)
      * smooth((distance - 300) / 100) * (1 - smooth((distance - 1900) / 400))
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
  const vertex = (x: number, y: number, z: number) => {
    const key = `${Math.round(x * 1000)}:${Math.round(y * 1000)}:${Math.round(z * 1000)}`
    const cached = vertices.get(key)
    if (cached) return cached
    const crown = noise(x, z, 8), broad = noise(x + 51, z - 83, 23)
    const height = seamHeight(x, z, rawHeight(x, z)) * smooth((y + 70) / 5)
    const index = positions.length / 3
    positions.push(x, y + height + 0.025, z)
    const shade = 0.75 + crown * 0.22 + broad * 0.14
    colors.push(base.r * shade, base.g * shade, base.b * shade)
    uv.push(x / 40, z / 40)
    const result = { index, active: height > 0.015 }
    vertices.set(key, result)
    return result
  }
  const triangle = (a: ReturnType<typeof vertex>, b: ReturnType<typeof vertex>, c: ReturnType<typeof vertex>) => {
    if (a.active || b.active || c.active) indices.push(a.index, b.index, c.index)
  }
  for (let i = 0; i < faces.count; i += 3) {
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
    if (distance + radius < 300 || distance - radius > 2300) continue
    const rows: ReturnType<typeof vertex>[][] = []
    for (let u = 0; u <= subdivisions; u++) {
      const row: ReturnType<typeof vertex>[] = []
      for (let v = 0; v <= subdivisions - u; v++) {
        const s = u / subdivisions, t = v / subdivisions
        row.push(vertex(ax * (1 - s - t) + bx * s + cx * t,
          ay * (1 - s - t) + by * s + cy * t, az * (1 - s - t) + bz * s + cz * t))
      }
      rows.push(row)
    }
    for (let u = 0; u < subdivisions; u++) for (let v = 0; v < subdivisions - u; v++) {
      triangle(rows[u][v], rows[u + 1][v], rows[u][v + 1])
      if (v < subdivisions - u - 1) triangle(rows[u + 1][v], rows[u + 1][v + 1], rows[u][v + 1])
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
