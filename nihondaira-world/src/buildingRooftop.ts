type Point = readonly [number, number]

export interface RooftopEquipment {
  kind: 'stair' | 'vent'
  corners: readonly [Point, Point, Point, Point]
  height: number
}

const cross = (a: Point, b: Point, c: Point) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

const inside = (p: Point, polygon: readonly Point[]) => {
  let result = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j]
    if ((a[1] > p[1]) !== (b[1] > p[1])
      && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) result = !result
  }
  return result
}

const pointSegmentDistance = (p: Point, a: Point, b: Point) => {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)
}

// 凹形の屋根でも、機器の辺が外周を横切らず、外周から離れていることを確かめる。
const fits = (corners: readonly Point[], outline: readonly Point[], margin: number) => {
  if (!corners.every(p => inside(p, outline))) return false
  for (let i = 0; i < corners.length; i++) for (let j = 0; j < outline.length; j++) {
    const a = corners[i], b = corners[(i + 1) % corners.length]
    const c = outline[j], d = outline[(j + 1) % outline.length]
    if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return false
    if (Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d),
      pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b)) < margin) return false
  }
  return true
}

// 公開用途と規模で対象を絞り、矩形の設備を屋根内に収める。配置と寸法は推定値。
export const getBuildingRooftopEquipment = (
  outline: readonly Point[], usages: readonly string[], area: number, height: number, floors: number,
): RooftopEquipment[] => {
  if (outline.length < 3 || !usages.length || !usages.every(u => ['401', '402', '403', '404', '421', '422'].includes(u))
    || area < 250 || height < 6.5 || floors < 2) return []
  let longest = 0, ux = 0, uz = 0
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length > longest) { longest = length; ux = (b[0] - a[0]) / length; uz = (b[1] - a[1]) / length }
  }
  if (longest < 4) return []
  const vx = -uz, vz = ux
  const us = outline.map(([x, z]) => x * ux + z * uz), vs = outline.map(([x, z]) => x * vx + z * vz)
  const centerU = (Math.min(...us) + Math.max(...us)) / 2, centerV = (Math.min(...vs) + Math.max(...vs)) / 2
  const result: RooftopEquipment[] = []
  const add = (kind: RooftopEquipment['kind'], u: number, v: number, width: number, depth: number, h: number) => {
    const at = (du: number, dv: number): Point => [(u + du) * ux + (v + dv) * vx, (u + du) * uz + (v + dv) * vz]
    const corners = [at(-width / 2, -depth / 2), at(width / 2, -depth / 2),
      at(width / 2, depth / 2), at(-width / 2, depth / 2)] as const
    if (!fits(corners, outline, 0.8)) return false
    // 同じ向きの矩形同士に最低0.6mの間隔を確保する。
    if (result.some(item => {
      const iu = item.corners.map(([x, z]) => x * ux + z * uz), iv = item.corners.map(([x, z]) => x * vx + z * vz)
      return u + width / 2 + 0.6 > Math.min(...iu) && u - width / 2 - 0.6 < Math.max(...iu)
        && v + depth / 2 + 0.6 > Math.min(...iv) && v - depth / 2 - 0.6 < Math.max(...iv)
    })) return false
    result.push({ kind, corners, height: h })
    return true
  }
  if (!add('stair', centerU, centerV, 2.4, 2, 1.8)) return []
  for (const offset of [3.2, -3.2]) add('vent', centerU + offset, centerV, 1.5, 1, 0.85)
  return result
}
