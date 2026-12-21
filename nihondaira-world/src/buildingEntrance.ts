type Point = readonly [number, number]

export interface BuildingEntranceStep {
  corners: readonly [Point, Point, Point, Point]
  bottom: number
  top: number
}

export interface BuildingEntrance {
  edge: number
  along: number
  threshold: number
  steps: BuildingEntranceStep[]
}

export type BuildingRailPoint = readonly [number, number, number]
export interface BuildingStairRailSegment {
  from: BuildingRailPoint
  to: BuildingRailPoint
  radius: number
}

// 段の内側に手すりを収め、踊り場から最下段まで支柱で支える。
export const getBuildingStairRailSegments = (entrance: BuildingEntrance): BuildingStairRailSegment[] => {
  const { steps } = entrance
  if (steps.length < 4) return []
  const result: BuildingStairRailSegment[] = []
  const point = (step: BuildingEntranceStep, side: number, depth: number): Point => {
    const [a, b, c, d] = step.corners
    const mix = (p: Point, q: Point, t: number): Point => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
    return mix(mix(a, b, side), mix(d, c, side), depth)
  }
  const add = (from: BuildingRailPoint, to: BuildingRailPoint, radius: number) => result.push({ from, to, radius })
  for (const side of [0.06, 0.94]) {
    const first = steps[0], last = steps[steps.length - 1]
    const start = point(first, side, 0.20), bend = point(first, side, 0.85), end = point(last, side, 0.5)
    const topStart: BuildingRailPoint = [start[0], first.top + 0.92, start[1]]
    const topBend: BuildingRailPoint = [bend[0], first.top + 0.92, bend[1]]
    const topEnd: BuildingRailPoint = [end[0], last.top + 0.92, end[1]]
    add(topStart, topBend, 0.022); add(topBend, topEnd, 0.022)
    add([start[0], first.top - 0.025, start[1]], topStart, 0.025)
    add([end[0], last.top - 0.025, end[1]], topEnd, 0.025)
    if (steps.length >= 5) {
      const middle = steps[Math.floor(steps.length / 2)], p = point(middle, side, 0.5)
      const length = Math.hypot(end[0] - bend[0], end[1] - bend[1])
      const t = Math.hypot(p[0] - bend[0], p[1] - bend[1]) / length
      const y = topBend[1] + (topEnd[1] - topBend[1]) * t
      add([p[0], middle.top - 0.025, p[1]], [p[0], y, p[1]], 0.025)
    }
  }
  return result
}

// 地表と一階床の差を調べ、道路側の安全な位置へ入口と段を収める。
export const getBuildingEntrance = (
  outline: readonly Point[], base: number, floorHeight: number,
  ground: (x: number, z: number) => number,
  roadDistance: (x: number, z: number) => number,
  clearOfRoad: (x: number, z: number) => boolean,
): BuildingEntrance | null => {
  const area = outline.reduce((sum, a, i) => {
    const b = outline[(i + 1) % outline.length]
    return sum + a[0] * b[1] - b[0] * a[1]
  }, 0)
  if (outline.length < 3 || Math.abs(area) < 0.01 || floorHeight < 2.2) return null
  const orientation = Math.sign(area)
  let best: BuildingEntrance | null = null, bestScore = Infinity
  for (let edge = 0; edge < outline.length; edge++) {
    const a = outline[edge], b = outline[(edge + 1) % outline.length]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 3.5) continue
    const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length
    const nx = dz * orientation, nz = -dx * orientation
    for (const fraction of [0.25, 0.5, 0.75]) {
      const along = length * fraction
      if (along < 1 || length - along < 1) continue
      const at = (u: number, outward: number): Point =>
        [a[0] + dx * (along + u) + nx * outward, a[1] + dz * (along + u) + nz * outward]
      const corners = (inner: number, outer: number): [Point, Point, Point, Point] =>
        [at(-0.58, inner), at(0.58, inner), at(0.58, outer), at(-0.58, outer)]
      const landing = corners(0.01, 0.60)
      const threshold = Math.max(base, ...landing.map(([x, z]) => ground(x, z) + 0.03))
      if (threshold > base + 0.55 || threshold + 2.05 > base + floorHeight - 0.10) continue
      const steps: BuildingEntranceStep[] = []
      let reachesGround = false
      for (let step = 0; step <= 6; step++) {
        const inner = step === 0 ? 0.01 : 0.60 + (step - 1) * 0.28
        const outer = step === 0 ? 0.60 : inner + 0.28
        const footprint = corners(inner, outer), heights = footprint.map(([x, z]) => ground(x, z))
        const top = threshold - step * 0.17
        if (!footprint.every(([x, z]) => clearOfRoad(x, z)) || top < Math.max(...heights) - 0.04) break
        steps.push({ corners: footprint, top, bottom: Math.min(...heights) - 0.15 })
        if (top - Math.min(...heights) <= 0.20) { reachesGround = true; break }
      }
      if (!reachesGround) continue
      const [x, z] = at(0, 0)
      const score = roadDistance(x, z) + Math.abs(threshold - base) * 5 + steps.length * 0.7
      if (score < bestScore) { bestScore = score; best = { edge, along, threshold, steps } }
    }
  }
  return best
}
