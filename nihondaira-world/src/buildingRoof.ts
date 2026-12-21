type Point = readonly [number, number]
import type { ObservedBuildingRoof } from './shizuokaBuildingRoofs'

// 点群で照合した屋根平面を、建物の基準高さに合わせて評価する。
export const getObservedBuildingRoofHeight = (roof: ObservedBuildingRoof, top: number, x: number, z: number) =>
  top + roof.offset + (x - roof.center[0]) * roof.slopeX + (z - roof.center[1]) * roof.slopeZ

export interface BuildingRoofLayout {
  kind: 'gable' | 'hip'
  rise: number
  corners: readonly [Point, Point, Point, Point]
  ridge: readonly [Point, Point]
}

const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])
const midpoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

// 住宅の用途が記録され、矩形に近い外形だけに推定屋根を置く。
export const getBuildingRoofLayout = (
  outline: readonly Point[], usages: readonly string[], height: number, floors: number, id: number,
): BuildingRoofLayout | null => {
  if (outline.length !== 4 || usages.length !== 1 || !['411', '413'].includes(usages[0])
    || height < 3 || height > 12 || floors < 1 || floors > 3) return null
  let corners = [...outline] as [Point, Point, Point, Point]
  if (distance(corners[0], corners[1]) > distance(corners[1], corners[2])) {
    corners = [corners[1], corners[2], corners[3], corners[0]]
  }
  const lengths = corners.map((p, i) => distance(p, corners[(i + 1) % 4]))
  if (Math.min(...lengths) < 3 || Math.max(...lengths) > 25
    || lengths[0] * lengths[1] < 25 || lengths[0] * lengths[1] > 250
    || Math.abs(lengths[0] - lengths[2]) / lengths[0] > 0.12
    || Math.abs(lengths[1] - lengths[3]) / lengths[1] > 0.12
    || lengths[1] < lengths[0] * 1.12) return null
  for (let i = 0; i < 4; i += 1) {
    const a = corners[i], b = corners[(i + 1) % 4], c = corners[(i + 2) % 4]
    const dot = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (lengths[i] * lengths[(i + 1) % 4])
    if (Math.abs(dot) > 0.17) return null
  }
  const rise = Math.min(1.8, lengths[0] * 0.22, height * 0.28)
  if (height - rise < Math.max(2.2, floors * 2.1)) return null
  const a = midpoint(corners[0], corners[1]), b = midpoint(corners[2], corners[3])
  const kind = id % 5 === 4 ? 'hip' : 'gable'
  if (kind === 'gable') return { kind, rise, corners, ridge: [a, b] }
  const length = distance(a, b), inset = Math.min(lengths[0] / 2, length * 0.35) / length
  const along = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  return { kind, rise, corners, ridge: [along(inset), along(1 - inset)] }
}
