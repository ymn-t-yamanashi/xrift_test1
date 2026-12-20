import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'

// 壁面に垂れる茎と折れた葉を、壁に沿う共有形状として生成する。
export const createWallVineGeometry = () => {
  const positions: number[] = [], colors: number[] = []
  const stemColor = new Color('#655c35')
  const leafColors = ['#45652e', '#567536', '#688342'].map((color) => new Color(color))
  const add = (point: Vector3, color: Color) => {
    positions.push(point.x, point.y, point.z)
    colors.push(color.r, color.g, color.b)
  }
  const stem = (a: Vector3, b: Vector3) => {
    const width = new Vector3(0.006, 0, 0)
    const left = a.clone().add(width), right = a.clone().sub(width)
    const endLeft = b.clone().addScaledVector(width, 0.6), endRight = b.clone().addScaledVector(width, -0.6)
    for (const p of [left, right, endLeft, right, endRight, endLeft]) add(p, stemColor)
  }
  const leaf = (base: Vector3, dx: number, dy: number, color: Color) => {
    const tip = base.clone().add(new Vector3(dx, dy, 0.008))
    const middle = base.clone().lerp(tip, 0.53)
    const across = new Vector3(-dy, dx, 0).normalize().multiplyScalar(0.027)
    const left = middle.clone().add(across), right = middle.clone().sub(across)
    const ridge = middle.clone().add(new Vector3(0, 0, 0.012))
    for (const p of [base, left, ridge, left, tip, ridge, tip, right, ridge, right, base, ridge]) add(p, color)
  }
  for (let branch = 0; branch < 3; branch += 1) {
    const spread = (branch - 1) * 0.16
    let previous = new Vector3(spread * 0.22, 0.045, -0.012)
    for (let step = 1; step <= 4; step += 1) {
      const t = step / 4
      const next = new Vector3(spread * t + Math.sin(step * 2 + branch) * 0.025, 0.045 - t * (0.44 + branch * 0.055), 0.008 + t * 0.012)
      stem(previous, next)
      const sign = (step + branch) % 2 ? 1 : -1
      leaf(next, sign * (0.075 + branch * 0.012), -0.055, leafColors[(step + branch) % leafColors.length])
      previous = next
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}
