import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import type { OBSERVED_PAVEMENT_NUMBER_MARKINGS } from './roadFixtures'
import { getPavementNumberUv } from './roadSignAppearance'

type Marking = typeof OBSERVED_PAVEMENT_NUMBER_MARKINGS[number]
type Vertex = { position: number[]; normal: number[]; u: number; v: number }

// 舗装の三角形を切り出し、数字の塗装を同じ面に沿わせる。
export const createPavementNumberGeometry = (road: BufferGeometry, marking: Marking) => {
  const position = road.getAttribute('position'), normal = road.getAttribute('normal')
  const uv = road.getAttribute('uv'), index = road.getIndex(), asphalt = road.groups[0]
  if (!position || !normal || !uv || !index || !asphalt || asphalt.materialIndex !== 0)
    throw new Error('道路の舗装面がありません')
  const start = marking.distanceMeters - marking.lengthMeters / 2
  const center = marking.lateralOffsetMeters * marking.side
  const positions: number[] = [], normals: number[] = [], uvs: number[] = []
  const vertex = (i: number): Vertex => {
    const station = uv.getY(i) * 12
    const lateral = (0.5 - uv.getX(i)) * getRoadSurfaceWidthAtDistance(station)
    return {
      position: [position.getX(i), position.getY(i), position.getZ(i)],
      normal: [normal.getX(i), normal.getY(i), normal.getZ(i)],
      u: (lateral - center) / marking.widthMeters + 0.5,
      v: (station - start) / marking.lengthMeters,
    }
  }
  const interpolate = (a: Vertex, b: Vertex, t: number): Vertex => {
    const lerp = (x: number, y: number) => x + (y - x) * t
    return { position: a.position.map((x, i) => lerp(x, b.position[i])),
      normal: a.normal.map((x, i) => lerp(x, b.normal[i])), u: lerp(a.u, b.u), v: lerp(a.v, b.v) }
  }
  for (let i = asphalt.start; i < asphalt.start + asphalt.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const stations = ids.map(id => uv.getY(id) * 12)
    if (Math.max(...stations) < start || Math.min(...stations) > start + marking.lengthMeters) continue
    let polygon = ids.map(vertex)
    for (const [axis, limit, sign] of [['u', 0, 1], ['u', 1, -1], ['v', 0, 1], ['v', 1, -1]] as const) {
      const clipped: Vertex[] = []
      for (let j = 0; j < polygon.length; j++) {
        const a = polygon[(j + polygon.length - 1) % polygon.length], b = polygon[j]
        const da = (a[axis] - limit) * sign, db = (b[axis] - limit) * sign
        if ((da >= 0) !== (db >= 0)) clipped.push(interpolate(a, b, da / (da - db)))
        if (db >= 0) clipped.push(b)
      }
      polygon = clipped
    }
    for (let j = 1; j + 1 < polygon.length; j++) {
      const tri = [polygon[0], polygon[j], polygon[j + 1]]
      const [a, b, c] = tri
      if (Math.abs((b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u)) < 1e-10) continue
      for (const v of tri) {
        positions.push(...v.position); normals.push(...v.normal)
        uvs.push(...getPavementNumberUv(marking.side, v.u, v.v))
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  return geometry
}
