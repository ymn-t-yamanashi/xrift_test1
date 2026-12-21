import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import { ROAD_CENTERLINE_POINTS } from './route'

// 静岡県2021年オルソ画像で線を判読できる山頂付近の11区画。位置と幅は画像からの推定。
export const ROADSIDE_STALL_DIVIDERS = Array.from({ length: 12 }, (_, i) => 6556.6 + i * 2.49)
const baseline = (station: number) => 15.6 - (station - 6556.6) * 1.4 / 27.4
const LINE_WIDTH = 0.12
export const PARKING_PAINT_CLEARANCE = 0.012

const imagePosition = (station: number, offset: number) => {
  const p = getRoadRenderPointAtDistance(station, ROAD_CENTERLINE_POINTS)
  const a = getRoadRenderPointAtDistance(station - 0.5, ROAD_CENTERLINE_POINTS)
  const b = getRoadRenderPointAtDistance(station + 0.5, ROAD_CENTERLINE_POINTS)
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  return [p.x - offset * (b.z - a.z) / length, p.z + offset * (b.x - a.x) / length] as const
}

// 描画済みの舗装三角形から塗装の高さを求める。
export const createParkingSurfaceSampler = (surface: BufferGeometry) => {
  const p = surface.getAttribute('position'), indices = surface.getIndex()!
  const cells = new Map<string, number[]>()
  const cell = (x: number) => Math.floor(x / 2)
  for (let i = 0; i < indices.count; i += 3) {
    const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2)
    for (let x = cell(Math.min(p.getX(a), p.getX(b), p.getX(c))); x <= cell(Math.max(p.getX(a), p.getX(b), p.getX(c))); x++) {
      for (let z = cell(Math.min(p.getZ(a), p.getZ(b), p.getZ(c))); z <= cell(Math.max(p.getZ(a), p.getZ(b), p.getZ(c))); z++) {
        const key = x + ':' + z, list = cells.get(key) ?? []
        list.push(i); cells.set(key, list)
      }
    }
  }
  return (x: number, z: number) => {
    for (const i of cells.get(cell(x) + ':' + cell(z)) ?? []) {
      const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2)
      const ax = p.getX(a), az = p.getZ(a), bx = p.getX(b) - ax, bz = p.getZ(b) - az
      const cx = p.getX(c) - ax, cz = p.getZ(c) - az, det = bx * cz - bz * cx
      if (Math.abs(det) < 1e-10) continue
      const u = ((x - ax) * cz - (z - az) * cx) / det
      const v = (bx * (z - az) - bz * (x - ax)) / det
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) {
        return p.getY(a) * (1 - u - v) + p.getY(b) * u + p.getY(c) * v
      }
    }
    throw new Error('区画線が舗装外にあります')
  }
}

export const createRoadsideParkingMarkings = (surface: BufferGeometry) => {
  const sample = createParkingSurfaceSampler(surface)
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const strip = (steps: number, edges: (t: number) => readonly [readonly [number, number], readonly [number, number]]) => {
    const first = positions.length / 3
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      for (const [side, [station, offset]] of edges(t).entries()) {
        const [x, z] = imagePosition(station, offset)
        positions.push(x, sample(x, z) + PARKING_PAINT_CLEARANCE, z)
        uvs.push(side, t * 4)
      }
    }
    for (let i = 0; i < steps; i++) {
      const a = first + i * 2
      const [ax, , az, bx, , bz, cx, , cz] = positions.slice(a * 3, (a + 3) * 3)
      const positive = (bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0
      if (positive) indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
      else indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  for (const station of ROADSIDE_STALL_DIVIDERS) {
    strip(14, t => [[station - LINE_WIDTH / 2, baseline(station) - LINE_WIDTH / 2 - (4.1 - LINE_WIDTH / 2) * t],
      [station + LINE_WIDTH / 2, baseline(station) - LINE_WIDTH / 2 - (4.1 - LINE_WIDTH / 2) * t]])
  }
  const start = ROADSIDE_STALL_DIVIDERS[0], end = ROADSIDE_STALL_DIVIDERS[ROADSIDE_STALL_DIVIDERS.length - 1]
  strip(90, t => {
    const station = start + (end - start) * t, offset = baseline(station)
    return [[station, offset - LINE_WIDTH / 2], [station, offset + LINE_WIDTH / 2]]
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices); geometry.computeVertexNormals()
  return geometry
}
