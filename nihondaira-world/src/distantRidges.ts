import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { COLORS } from './constants'

type Ridge = {
  x: number
  z: number
  halfWidth: number
  halfDepth: number
  summit: number
  seed: number
  shade: string
}

export const DISTANT_RIDGES: readonly Ridge[] = [
  { x: 100, z: -1050, halfWidth: 306, halfDepth: 170, summit: 180, seed: 1, shade: COLORS.distantMountain },
  { x: 600, z: -1150, halfWidth: 700, halfDepth: 250, summit: 126, seed: 4, shade: COLORS.distantHaze },
  { x: 1100, z: -900, halfWidth: 288, halfDepth: 180, summit: 232, seed: 7, shade: COLORS.distantMountain },
]

// 景観用の推定稜線。実際の山の標高や位置を表す測量地形ではない。
export const createDistantRidgeGeometry = (ridge: Ridge) => {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const columns = 48, rows = 24, base = -85
  const shade = new Color(ridge.shade)
  const lower = new Color('#65776f')
  for (let row = 0; row <= rows; row += 1) {
    const v = row / rows * 2 - 1
    for (let column = 0; column <= columns; column += 1) {
      const u = column / columns * 2 - 1
      const spine = 0.19 * Math.sin(u * 4.1 + ridge.seed) + 0.07 * Math.sin(u * 8.3 - ridge.seed)
      const side = v < spine ? (v - spine) / (1 + spine) : (v - spine) / (1 - spine)
      const edge = Math.min(1, Math.max(0, (1 - Math.abs(u)) * 2.2))
      const length = edge * edge * (3 - 2 * edge)
      const cross = Math.pow(Math.max(0, 1 - side * side), 1.35)
      const crest = 0.78 + 0.10 * Math.cos(u * 6 + ridge.seed)
        + 0.035 * Math.sin(u * 12 - ridge.seed) + 0.015 * Math.cos(u * 21 + ridge.seed)
      const gullies = 1 - 0.09 * Math.abs(Math.sin(u * 23 + v * 5 + ridge.seed)) * Math.abs(side)
      const height = base + (ridge.summit - base) * length * cross * crest * gullies
      positions.push(ridge.x + u * ridge.halfWidth, height, ridge.z + v * ridge.halfDepth)
      const color = lower.clone().lerp(shade, Math.min(1, Math.max(0, (height - base) / 100)))
      color.multiplyScalar(0.96 + 0.04 * Math.cos(u * 19 + v * 9 + ridge.seed))
      colors.push(color.r, color.g, color.b)
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const a = row * (columns + 1) + column, b = a + columns + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
