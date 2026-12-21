import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry, Vector3 } from 'three'

const variation = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 4.23) * 43758.5453
  return value - Math.floor(value)
}

// 枝に固定した湾曲面を交差させ、針葉の向きと枝先の垂れを表す。
const createConiferBranches = (reduced: boolean, pine: boolean) => {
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
  if (pine) {
    // アカマツの枝葉を幹の上部に広げ、下枝の少ない不規則な樹冠を作る。
    const layers = [[2.12, 0.86, 5], [2.79, 1.02, 6], [3.32, 0.94, 6], [3.68, 0.58, 4]]
    layers.forEach(([height, radius, count], tier) => {
      for (let branch = 0; branch < count; branch += 1) {
        const seed = 701 + tier * 31 + branch
        const angle = branch / count * Math.PI * 2 + tier * 1.71 + variation(seed) * 0.34
        const dx = Math.cos(angle), dz = Math.sin(angle)
        const reach = radius * (0.78 + variation(seed + 1) * 0.32)
        const start = new Vector3(0, height - 0.23, 0)
        const joint = new Vector3(dx * reach * 0.55, height - 0.08, dz * reach * 0.55)
        const end = new Vector3(dx * reach, height + 0.10, dz * reach)
        stem(start, joint, reach * 0.022)
        stem(joint, end, reach * 0.014)
        const shade = 0.76 + variation(seed + 2) * 0.22
        spray(joint, end, reach * 0.37, 0.12, shade)
        spray(joint, end, reach * 0.30, 1.25, shade * 0.94)
        for (const side of reduced ? [branch % 2 ? -1 : 1] : [-1, 1]) {
          const direction = angle + side * 0.56
          const tip = new Vector3(Math.cos(direction) * reach * 1.04,
            height + 0.05 + variation(seed + side + 7) * 0.15, Math.sin(direction) * reach * 1.04)
          spray(joint, tip, reach * 0.26, side * 0.55, shade)
        }
        if (!reduced) {
          // 近景では枝先に二葉の針を置き、面の輪郭にも細い先端を作る。
          for (let bud = 0; bud < 3; bud += 1) {
            const base = joint.clone().lerp(end, 0.55 + bud * 0.22)
            for (const side of [-1, 1]) {
              const heading = angle + side * (0.42 + variation(seed + bud + 33) * 0.35)
              const length = 0.035 + variation(seed + bud + 41) * 0.020
              const tip = base.clone().add(new Vector3(Math.cos(heading) * length,
                length * (0.25 + variation(seed + bud + 51) * 0.6), Math.sin(heading) * length))
              const across = new Vector3(-Math.sin(heading), 0, Math.cos(heading)).multiplyScalar(0.002)
              const ridge = base.clone().add(new Vector3(0, 0.0015, 0))
              const color = [0.45, 0.62, 0.34]
              for (const point of [base.clone().sub(across), ridge, tip, ridge, base.clone().add(across), tip])
                vertex(point, 0.045, 0.045, color)
            }
          }
        }
      }
    })
    for (let i = 0; i < 3; i += 1) {
      const angle = i * Math.PI * 2 / 3
      spray(new Vector3(0, 3.78, 0), new Vector3(Math.cos(angle) * 0.26, 4.03, Math.sin(angle) * 0.26),
        0.16, i * 0.5, 0.94)
    }
  } else {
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
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

export const createDetailedConiferCanopyGeometry = (reduced = false) => createConiferBranches(reduced, false)
export const createPineCanopyGeometry = (reduced = false) => createConiferBranches(reduced, true)

// 遠距離でもアカマツの上部に広がる枝葉と下部の空間を残す。
export const createDistantPineCanopyGeometry = () => {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = []
  const lobe = new IcosahedronGeometry(1, 0)
  const p = lobe.getAttribute('position'), uv = lobe.getAttribute('uv')
  const direction = new Vector3()
  const clusters = [
    [-0.55, 2.37, 0.10, 0.49, 0.23, 0.45], [0.46, 2.54, -0.18, 0.55, 0.26, 0.45],
    [0.05, 2.69, 0.50, 0.50, 0.27, 0.43], [-0.40, 2.96, -0.42, 0.50, 0.27, 0.46],
    [0.46, 3.12, 0.30, 0.52, 0.28, 0.46], [-0.27, 3.42, 0.21, 0.48, 0.29, 0.43],
    [0.28, 3.63, -0.13, 0.42, 0.27, 0.39], [0.03, 3.85, 0.02, 0.28, 0.22, 0.28],
  ]
  clusters.forEach(([x, y, z, sx, sy, sz], seed) => {
    for (let i = 0; i < p.count; i += 1) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i)
      const rough = 1 + Math.sin(px * 8 + pz * 6 + seed) * 0.10
      positions.push(x + px * sx * rough, y + py * sy * rough, z + pz * sz * rough)
      direction.set(px / sx, py / sy, pz / sz).normalize()
      normals.push(direction.x, direction.y, direction.z)
      uvs.push(uv.getX(i) + seed * 0.17, uv.getY(i) + seed * 0.13)
      const shade = 0.70 + (direction.y * 0.5 + 0.5) * 0.30 + Math.sin(px * 13 + pz * 9 + seed) * 0.025
      colors.push(shade * 1.01, shade, shade * 0.98)
    }
  })
  lobe.dispose()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}
