import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { BROADLEAF_SPRAY_WHITE_UV, getBroadleafSprayUv } from './broadleafSprays'

const variation = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 4.23) * 43758.5453
  return value - Math.floor(value)
}

// 幹の枝先から細枝を伸ばし、葉柄の位置に折れた葉身を配置する。
const createSprayCanopyGeometry = (medium: boolean) => {
  const vertices: number[] = [], uvs: number[] = [], colors: number[] = []
  const vertex = (point: Vector3, u: number, v: number, color: number[]) => {
    vertices.push(point.x, point.y, point.z)
    uvs.push(u, v)
    colors.push(...color)
  }
  const twig = (start: Vector3, end: Vector3, radius: number) => {
    const axis = end.clone().sub(start).normalize()
    const across = new Vector3(0, 1, 0).cross(axis).normalize()
    const up = axis.clone().cross(across).normalize()
    const ring = (center: Vector3, r: number, i: number) => center.clone()
      .addScaledVector(across, Math.cos(i * Math.PI * 2 / 3) * r)
      .addScaledVector(up, Math.sin(i * Math.PI * 2 / 3) * r)
    const color = [0.20, 0.16, 0.08]
    for (let i = 0; i < 3; i += 1) {
      const a = ring(start, radius, i), b = ring(start, radius, i + 1)
      const c = ring(end, radius * 0.25, i), d = ring(end, radius * 0.25, i + 1)
      for (const point of [a, b, c, b, d, c]) vertex(point, BROADLEAF_SPRAY_WHITE_UV, BROADLEAF_SPRAY_WHITE_UV, color)
    }
  }
  const leaf = (base: Vector3, angle: number, seed: number) => {
    const direction = new Vector3(Math.cos(angle), 0.15 + variation(seed) * 0.6, Math.sin(angle)).normalize()
    const side = new Vector3(-Math.sin(angle), 0, Math.cos(angle))
    const length = 0.055 + variation(seed + 1) * 0.035
    const width = length * (0.25 + variation(seed + 2) * 0.09)
    const tip = base.clone().addScaledVector(direction, length)
    const middle = base.clone().addScaledVector(direction, length * 0.48)
    const left = middle.clone().addScaledVector(side, width)
    const right = middle.clone().addScaledVector(side, -width)
    const ridge = middle.clone().add(new Vector3(0, length * 0.10, 0))
    const shade = 0.74 + variation(seed + 3) * 0.32
    const color = [shade * 0.23, shade * 0.30, shade * 0.17]
    for (const [a, b, c] of [[base, left, ridge], [left, tip, ridge], [tip, right, ridge], [right, base, ridge]]) {
      vertex(a, BROADLEAF_SPRAY_WHITE_UV, BROADLEAF_SPRAY_WHITE_UV, color)
      vertex(b, BROADLEAF_SPRAY_WHITE_UV, BROADLEAF_SPRAY_WHITE_UV, color)
      vertex(c, BROADLEAF_SPRAY_WHITE_UV, BROADLEAF_SPRAY_WHITE_UV, color)
    }
  }
  const spray = (start: Vector3, end: Vector3, rotation: number, seed: number) => {
    const axis = end.clone().sub(start).normalize()
    const side = new Vector3(0, 1, 0).cross(axis).normalize().applyAxisAngle(axis, rotation)
    const normal = axis.clone().cross(side).normalize()
    const rows: Vector3[][] = []
    for (const t of medium ? [0, 1] : [0, 0.5, 1]) {
      const center = start.clone().lerp(end, t).addScaledVector(normal, Math.sin(t * Math.PI) * 0.025)
      const width = (medium ? 0.28 : 0.20) + variation(seed) * 0.045
      rows.push([
        center.clone().addScaledVector(side, -width).addScaledVector(normal, -0.025),
        center,
        center.clone().addScaledVector(side, width).addScaledVector(normal, -0.025),
      ])
    }
    const shade = 0.85 + variation(seed + 1) * 0.20
    const color = [shade, shade, shade]
    const rowCount = rows.length - 1
    for (let row = 0; row < rowCount; row += 1) for (let col = 0; col < 2; col += 1) {
      const put = (r: number, c: number) => {
        const u = Math.floor(seed / 4) % 2 ? c / 2 : 1 - c / 2
        const [tu, tv] = getBroadleafSprayUv(0.12 + u * 0.84, 0.03 + r / rowCount * 0.94, seed)
        vertex(rows[r][c], tu, tv, color)
      }
      put(row, col); put(row + 1, col); put(row, col + 1)
      put(row + 1, col); put(row + 1, col + 1); put(row, col + 1)
    }
  }
  const tips: Array<{ point: Vector3; angle: number }> = []
  // 枝先の位置は createTreeWoodGeometry(true) の枝と合わせる。
  for (let i = 0; i < 6; i += 1) {
    const angle = i * 2.39996, reach = 0.55 + variation(i + 17) * 0.20
    tips.push({ point: new Vector3(Math.cos(angle) * reach, 1.3 + i * 0.19 + 0.75, Math.sin(angle) * reach), angle })
    tips.push({
      point: new Vector3(Math.cos(angle) * reach * 0.55, 1.3 + i * 0.19 + 0.37, Math.sin(angle) * reach * 0.55),
      angle: angle + (i % 2 ? 0.7 : -0.7),
    })
  }
  for (let i = 0; i < 3; i += 1) {
    tips.push({ point: new Vector3(0.04, 3.05, 0), angle: i * Math.PI * 2 / 3 })
  }
  tips.forEach(({ point, angle }, branch) => {
    for (let fork = 0; fork < 3; fork += 1) {
      const seed = branch * 101 + fork * 23
      const heading = angle + (fork - 1) * 0.85
      const end = point.clone().add(new Vector3(Math.cos(heading), 0.35 + variation(seed + 9) * 0.45, Math.sin(heading))
        .multiplyScalar(0.14 + variation(seed + 10) * 0.10))
      twig(point, end, 0.009)
      // 葉群面は枝に固定し、異なる角度で重ねて輪郭に隙間を作る。
      const layers = medium ? 3 : 4
      for (let layer = 0; layer < layers; layer += 1) {
        const direction = heading + (layer - (layers - 1) / 2) * (medium ? 0.9 : 0.42)
        const start = point.clone().lerp(end, layer * 0.12)
        const tip = start.clone().add(new Vector3(Math.cos(direction), 0.25 + layer * 0.10, Math.sin(direction))
          .multiplyScalar(0.40 + variation(seed + layer + 51) * 0.10))
        spray(start, tip, (layer - 1.5) * 0.8 + variation(seed + layer + 54) * 0.3, seed + layer)
      }
      if (medium) continue
      for (let shoot = 0; shoot < 3; shoot += 1) {
        const direction = heading + (shoot - 1) * 0.94
        const start = point.clone().lerp(end, 0.5 + shoot * 0.25)
        const finish = start.clone().add(new Vector3(Math.cos(direction), 0.2 + variation(seed + shoot + 15) * 0.55, Math.sin(direction))
          .multiplyScalar(0.12 + variation(seed + shoot + 19) * 0.07))
        twig(start, finish, 0.004)
        for (let n = 0; n < 6; n += 1) {
          const base = start.clone().lerp(finish, 0.24 + n * 0.15)
          leaf(base, direction + (n % 2 ? 1 : -1) * (0.55 + variation(seed + n + 31) * 0.45), seed * 31 + shoot * 7 + n)
        }
      }
    }
  })
  const sprigs = new BufferGeometry()
  sprigs.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  sprigs.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  sprigs.setAttribute('color', new Float32BufferAttribute(colors, 3))
  sprigs.computeVertexNormals()
  return sprigs
}

export const createDetailedBroadleafCanopyGeometry = () => createSprayCanopyGeometry(false)

// 中距離では立体葉と小枝を省き、折れた枝葉の面を共有する。
export const createMediumBroadleafCanopyGeometry = () => createSprayCanopyGeometry(true)
