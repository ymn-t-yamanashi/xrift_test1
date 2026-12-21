import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'

const variation = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 4.23) * 43758.5453
  return value - Math.floor(value)
}

// 枝に固定した湾曲面を交差させ、針葉の向きと枝先の垂れを表す。
export const createDetailedConiferCanopyGeometry = (reduced = false) => {
  const positions: number[] = [], uvs: number[] = [], colors: number[] = []
  const vertex = (p: Vector3, u: number, v: number, color: number[]) => {
    positions.push(p.x, p.y, p.z)
    uvs.push(u, v)
    colors.push(...color)
  }
  const stem = (start: Vector3, end: Vector3, radius: number) => {
    const axis = end.clone().sub(start).normalize()
    const side = new Vector3(0, 1, 0).cross(axis).normalize()
    const up = axis.clone().cross(side).normalize()
    const ring = (center: Vector3, r: number, i: number) => center.clone()
      .addScaledVector(side, Math.cos(i * Math.PI * 2 / 3) * r)
      .addScaledVector(up, Math.sin(i * Math.PI * 2 / 3) * r)
    const color = [0.24, 0.17, 0.09]
    for (let i = 0; i < 3; i += 1) {
      const a = ring(start, radius, i), b = ring(start, radius, i + 1)
      const c = ring(end, radius * 0.18, i), d = ring(end, radius * 0.18, i + 1)
      for (const p of [a, b, c, b, d, c]) vertex(p, 0.045, 0.045, color)
    }
  }
  const spray = (start: Vector3, end: Vector3, width: number, roll: number, shade: number) => {
    const axis = end.clone().sub(start).normalize()
    const side = new Vector3(0, 1, 0).cross(axis).normalize().applyAxisAngle(axis, roll)
    const normal = axis.clone().cross(side).normalize()
    const rows: Vector3[][] = []
    for (const t of reduced ? [0, 1] : [0, 0.5, 1]) {
      const center = start.clone().lerp(end, t).addScaledVector(normal, Math.sin(t * Math.PI) * width * 0.20)
      rows.push([
        center.clone().addScaledVector(side, -width).addScaledVector(normal, -width * 0.18),
        center,
        center.clone().addScaledVector(side, width).addScaledVector(normal, -width * 0.18),
      ])
    }
    const color = [shade, shade, shade]
    for (let r = 0; r < rows.length - 1; r += 1) for (let c = 0; c < 2; c += 1) {
      const put = (row: number, col: number) => vertex(rows[row][col], 0.12 + col * 0.38,
        0.03 + row / (rows.length - 1) * 0.94, color)
      put(r, c); put(r + 1, c); put(r, c + 1)
      put(r + 1, c); put(r + 1, c + 1); put(r, c + 1)
    }
  }
  const tiers = [[1.05, 0.96], [1.67, 0.87], [2.30, 0.72], [2.94, 0.52], [3.56, 0.26]]
  stem(new Vector3(-0.04, 2.65, 0.02), new Vector3(0.025, 4.03, 0.015), 0.033)
  // 主枝の間に短い斜めの枝葉を置き、幹の周囲に連続した樹冠を作る。
  for (let tier = 0; tier < tiers.length - 1; tier += 1) {
    const [height, radius] = tiers[tier]
    const nextHeight = tiers[tier + 1][0]
    for (let branch = 0; branch < 4; branch += 1) {
      const seed = tier * 17 + branch + 210
      const angle = branch * Math.PI / 2 + tier * 1.71 + 0.76 + variation(seed) * 0.24
      const reach = radius * (0.54 + variation(seed + 7) * 0.15)
      const start = new Vector3(0, (height + nextHeight) * 0.5 + reach * 0.22, 0)
      const tip = new Vector3(Math.cos(angle) * reach, start.y - reach * 0.46, Math.sin(angle) * reach)
      spray(start, tip, reach * 0.34, 0.35, 0.82)
      if (!reduced) spray(start, tip, reach * 0.28, 1.45, 0.78)
    }
  }
  tiers.forEach(([height, radius], tier) => {
    // 幹に近い枝も葉で覆い、枝の間に上下方向の重なりを作る。
    for (let inner = 0; inner < 4; inner += 1) {
      const angle = inner * Math.PI / 2 + tier * 1.71
      const start = new Vector3(0, height + radius * 0.20, 0)
      const tip = new Vector3(Math.cos(angle) * radius * 0.64,
        height - radius * (0.34 + variation(tier * 13 + inner) * 0.16), Math.sin(angle) * radius * 0.64)
      spray(start, tip, radius * 0.25, (inner % 2 ? 1 : -1) * 0.65, 0.72)
    }
    const count = tier < 3 ? 6 : 5
    for (let branch = 0; branch < count; branch += 1) {
      const seed = tier * 31 + branch
      const angle = branch / count * Math.PI * 2 + tier * 1.71 + variation(seed + 1) * 0.22
      const dx = Math.cos(angle), dz = Math.sin(angle)
      const reach = radius * (0.83 + variation(seed + 7) * 0.25)
      const y = height + (variation(seed + 9) - 0.5) * 0.14
      const start = new Vector3(dx * reach * 0.08, y + reach * 0.10, dz * reach * 0.08)
      const end = new Vector3(dx * reach * 1.14, y - reach * 0.22, dz * reach * 1.14)
      stem(start, end, reach * 0.018)
      const shade = 0.76 + variation(seed + 12) * 0.22
      spray(start, end, reach * 0.30, 0, shade)
      spray(start.clone().lerp(end, 0.18), end, reach * 0.23, 1.15, shade * 0.92)
      for (const side of reduced ? [(branch + tier) % 2 ? -1 : 1] : [-1, 1]) {
        const base = start.clone().lerp(end, 0.28)
        const direction = angle + side * 0.48
        const tip = new Vector3(
          Math.cos(direction) * reach * 1.12,
          y - reach * (0.34 + variation(seed + side + 19) * 0.15),
          Math.sin(direction) * reach * 1.12,
        )
        spray(base, tip, reach * 0.20, side * 0.38, shade)
      }
    }
  })
  for (let i = 0; i < 3; i += 1) {
    spray(new Vector3(0, 3.55, 0), new Vector3(0.025, 4.08, 0.015), 0.11, i * Math.PI / 3, 0.95)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}
