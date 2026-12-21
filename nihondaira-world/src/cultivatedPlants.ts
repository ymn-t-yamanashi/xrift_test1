import { Color, CylinderGeometry, IcosahedronGeometry, SphereGeometry, BufferGeometry, Float32BufferAttribute, DataTexture, RGBAFormat, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, Vector3, Quaternion, Matrix4 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight, getTerrainPlacementGrid } from './terrainPlacement'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getVegetationKind, isInsideVegetationArea, VEGETATION_AREAS } from './vegetationMap'
import { FARMLAND_POLYGONS } from './farmlandData'
import { getFarmlandInfluence, getFarmlandParcelAxis, isInsideFarmlandParcel } from './farmland'
import type { RoadPoint } from './route'

export interface CultivatedPlant {
  x: number; y: number; z: number; angle: number; slope: number; shade: number
  kind: 'tea' | 'bamboo' | 'shrub' | 'orchard'; scale: number
  teaEndHeights?: readonly [number, number]
}

export const TEA_HEDGE_SEGMENT_LENGTH = 2.15

// 隣接区間の端面が同じ高さ・位置になるよう、横断面を垂直に保つ。
export const getTeaHedgeMatrix = (plant: CultivatedPlant) => {
  if (!plant.teaEndHeights) throw new Error('茶畝の端部高さがありません')
  const [start, end] = plant.teaEndHeights
  const c = Math.cos(plant.angle), s = Math.sin(plant.angle)
  return new Matrix4().set(
    c, 0, -s, plant.x,
    (end - start) / TEA_HEDGE_SEGMENT_LENGTH, 1, 0, (start + end) / 2,
    s, 0, c, plant.z,
    0, 0, 0, 1,
  )
}

const random = (x: number, z: number, seed: number) => {
  let n = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d) ^ seed
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// 植生図の区画内に茶畝・竹林・低木・果樹の候補を置く。配置間隔は推定。
export const createCultivatedPlants = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  canPlace: (x: number, y: number, z: number, radius: number) => boolean,
) => {
  const plants: CultivatedPlant[] = []
  const grid = getTerrainPlacementGrid(points)
  const maxX = grid.minX + grid.cellsX * grid.stepX, maxZ = grid.minZ + grid.cellsZ * grid.stepZ
  const areas = VEGETATION_AREAS.filter(area => ['T', 'B', 'S', 'O'].includes(area.polygon[0]))
    .map(area => ({
      kind: area.polygon[0], angle: area.polygon[2],
      minX: area.minX, maxX: area.maxX, minZ: area.minZ, maxZ: area.maxZ,
      parcel: false,
      contains: (x: number, z: number, margin: number) => isInsideVegetationArea(x, z, area, margin),
    }))
  // 畑の区画と茶畑の植生分類が重なる部分で、区画ごとの畝方向を使う。
  for (const [kind, rings] of FARMLAND_POLYGONS) {
    if (kind !== 200) continue
    const outer = rings[0], xs = outer.map(p => p[0] / 2), zs = outer.map(p => p[1] / 2)
    areas.push({
      kind: 'T', angle: getFarmlandParcelAxis(outer),
      minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs),
      parcel: true,
      contains: (x, z, margin) => isInsideFarmlandParcel(rings, x, z, margin)
        && getVegetationKind(x, z, margin) === 'T',
    })
  }
  for (const area of areas) {
    const { kind, angle } = area
    const c = Math.cos(angle), s = Math.sin(angle)
    const x0 = Math.max(grid.minX + 2, area.minX), x1 = Math.min(maxX - 2, area.maxX)
    const z0 = Math.max(grid.minZ + 2, area.minZ), z1 = Math.min(maxZ - 2, area.maxZ)
    if (x0 >= x1 || z0 >= z1) continue
    const corners = [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]
    const us = corners.map(([x, z]) => x * c + z * s)
    const vs = corners.map(([x, z]) => -x * s + z * c)
    const du = kind === 'T' ? TEA_HEDGE_SEGMENT_LENGTH : kind === 'B' ? 3.6 : kind === 'O' ? 5.5 : 2.8
    const dv = kind === 'T' ? 1.9 : kind === 'B' ? 3.6 : kind === 'O' ? 5 : 2.8
    for (let i = Math.ceil(Math.min(...us) / du); i <= Math.floor(Math.max(...us) / du); i++) {
      for (let j = Math.ceil(Math.min(...vs) / dv); j <= Math.floor(Math.max(...vs) / dv); j++) {
        const u = i * du + (kind !== 'T' ? (random(i, j, 7) - 0.5) * 1.1 : 0)
        const v = j * dv + (kind !== 'T' ? (random(i, j, 8) - 0.5) * 1.1 : 0)
        const x = u * c - v * s, z = u * s + v * c
        if (x < grid.minX + 2 || x > maxX - 2 || z < grid.minZ + 2 || z > maxZ - 2) continue
        const radius = kind === 'T' ? 1.18 : kind === 'B' ? 1.3 : kind === 'O' ? 1.75 : 0.85
        if (kind === 'T' && !area.parcel && getFarmlandInfluence(x, z) > 0.5) continue
        if (!area.contains(x, z, radius + 1)) continue
        // 茶畝の両端も区画内に収める。
        if (kind === 'T' && (!area.contains(x + c, z + s, 0.6)
          || !area.contains(x - c, z - s, 0.6))) continue
        const projection = getNearestRouteProjection(x, z, points, index)
        if (projection.nearestDistance > 300
          || projection.nearestDistance < getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2 + radius + 0.5) continue
        const ground = getTerrainHeight(x, z, points, index)
        const y = getTerrainPlacementHeight(x, z, points, index, ground)
        if (!canPlace(x, y, z, radius)) continue
        let slope = 0
        let teaEndHeights: readonly [number, number] | undefined
        if (kind === 'T') {
          const at = (xx: number, zz: number) => {
            const g = getTerrainHeight(xx, zz, points, index)
            return getTerrainPlacementHeight(xx, zz, points, index, g)
          }
          const half = TEA_HEDGE_SEGMENT_LENGTH / 2
          teaEndHeights = [at(x - c * half, z - s * half) - 0.06, at(x + c * half, z + s * half) - 0.06]
          slope = Math.atan2(teaEndHeights[1] - teaEndHeights[0], TEA_HEDGE_SEGMENT_LENGTH)
        }
        plants.push({ x, y: y - 0.06, z, angle: kind === 'T' ? angle : random(i, j, 9) * Math.PI * 2,
          slope, teaEndHeights, shade: kind === 'T' ? 0.86 + random(j, Math.round(angle * 1000), 10) * 0.12
            : 0.83 + random(i, j, 10) * 0.17, scale: kind === 'O' ? 0.88 + random(i, j, 11) * 0.2 : 1,
          kind: kind === 'T' ? 'tea' : kind === 'B' ? 'bamboo' : kind === 'O' ? 'orchard' : 'shrub' })
      }
    }
  }
  return plants
}

const colored = (geometry: BufferGeometry, color: string) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  if (g !== geometry) geometry.dispose()
  const c = new Color(color), values: number[] = []
  for (let i = 0; i < g.getAttribute('position').count; i++) values.push(c.r, c.g, c.b)
  g.setAttribute('color', new Float32BufferAttribute(values, 3))
  return g
}

export const createTeaHedgeGeometry = () => {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [], normals: number[] = []
  const profile = [[-0.62, 0.04], [-0.60, 0.42], [-0.38, 0.74], [0, 0.83],
    [0.38, 0.74], [0.60, 0.42], [0.62, 0.04]]
  // 静岡市公開の日本平写真に見られる濃い緑と剪定面の色を参考にする。
  const base = new Color('#425d2f'), top = new Color('#628042')
  for (let row = 0; row < 3; row++) {
    const x = (row - 1) * TEA_HEDGE_SEGMENT_LENGTH / 2
    for (let j = 0; j < profile.length; j++) {
      const [z, height] = profile[j]
      const y = height + (row === 1 ? 0.035 * Math.sin(j * 1.7 + 0.4) : 0)
      positions.push(x, y, z)
      const before = profile[Math.max(0, j - 1)], after = profile[Math.min(profile.length - 1, j + 1)]
      const ny = after[0] - before[0], nz = before[1] - after[1], length = Math.hypot(ny, nz)
      normals.push(0, ny / length, nz / length)
      const color = base.clone().lerp(top, Math.max(0, y / 0.85) * 0.82)
      colors.push(color.r, color.g, color.b)
      uv.push(row / 2, j / (profile.length - 1))
      if (row > 0 && j > 0) {
        const d = row * profile.length + j, c = d - 1, b = d - profile.length, a = b - 1
        indices.push(a, b, c, b, d, c)
      }
    }
  }
  // 隣の区間と断面を共有するため、端面を重ねない。
  const geometry = new BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  return geometry
}

// 近景の剪定面に、茶葉の細長い形と中央の折れを加える。
export const createTeaSprigGeometry = () => {
  const positions: number[] = [], colors: number[] = []
  const profile = [[-0.62, 0.04], [-0.60, 0.42], [-0.38, 0.74], [0, 0.83],
    [0.38, 0.74], [0.60, 0.42], [0.62, 0.04]]
  const lengths = profile.slice(1).map(([z, y], i) => Math.hypot(z - profile[i][0], y - profile[i][1]))
  const total = lengths.reduce((a, b) => a + b, 0)
  const palette = ['#536f32', '#63803b', '#718849', '#48652e'].map(c => new Color(c))
  for (let leaf = 0; leaf < 88; leaf++) {
    const seed = leaf
    const x = ((leaf % 11 + 0.15 + random(seed, 1, 71) * 0.7) / 11 - 0.5)
      * (TEA_HEDGE_SEGMENT_LENGTH - 0.18)
    let along = ((Math.floor(leaf / 11) + random(seed, 2, 73)) / 8) * total
    let section = 0
    while (section < lengths.length - 1 && along > lengths[section]) {
      along -= lengths[section]; section++
    }
    const [za, ya] = profile[section], [zb, yb] = profile[section + 1]
    const t = along / lengths[section]
    const normal = new Vector3(0, zb - za, ya - yb).normalize()
    const cross = new Vector3(0, yb - ya, zb - za).normalize()
    const root = new Vector3(x, ya + (yb - ya) * t, za + (zb - za) * t).addScaledVector(normal, -0.014)
    const angle = random(seed, 3, 79) * Math.PI * 2
    const forward = new Vector3(Math.cos(angle), 0, 0).addScaledVector(cross, Math.sin(angle))
      .addScaledVector(normal, 0.30 + random(seed, 4, 83) * 0.35).normalize()
    const side = new Vector3().crossVectors(forward, normal).normalize()
    const length = 0.085 + random(seed, 5, 89) * 0.045
    const width = 0.015 + random(seed, 6, 97) * 0.009
    const tip = root.clone().addScaledVector(forward, length)
    const left1 = root.clone().addScaledVector(forward, length * 0.30).addScaledVector(side, width * 0.82)
    const right1 = root.clone().addScaledVector(forward, length * 0.30).addScaledVector(side, -width * 0.82)
    const left2 = root.clone().addScaledVector(forward, length * 0.65).addScaledVector(side, width)
    const right2 = root.clone().addScaledVector(forward, length * 0.65).addScaledVector(side, -width)
    const ridge1 = root.clone().addScaledVector(forward, length * 0.30).addScaledVector(normal, 0.006)
    const ridge2 = root.clone().addScaledVector(forward, length * 0.65).addScaledVector(normal, 0.008)
    const color = palette[Math.floor(random(seed, 7, 101) * palette.length)]
    for (const v of [root, left1, ridge1, root, ridge1, right1,
      left1, left2, ridge2, left1, ridge2, ridge1, ridge1, ridge2, right2, ridge1, right2, right1,
      left2, tip, ridge2, ridge2, tip, right2]) {
      positions.push(v.x, v.y, v.z); colors.push(color.r, color.g, color.b)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

// 茶葉の細かな明暗を周期的な画像として生成する。
export const createTeaLeafTexture = () => {
  const size = 256, pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, v = 155 + Math.floor(random(x, y, 21) * 23)
    pixels.set([v, v, v, 255], i)
  }
  for (let n = 0; n < 6200; n++) {
    const x = random(n, 1, 31) * size, y = random(n, 2, 37) * size
    const angle = random(n, 3, 41) * Math.PI, c = Math.cos(angle), s = Math.sin(angle)
    const length = 2.5 + random(n, 4, 43) * 2.5, width = 0.8 + random(n, 5, 47) * 1.1
    const light = 195 + random(n, 6, 53) * 60
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      const u = (dx * c + dy * s) / length, v = (-dx * s + dy * c) / width
      if (u * u + v * v > 1) continue
      const px = (Math.floor(x) + dx + size) % size, py = (Math.floor(y) + dy + size) % size
      const i = (py * size + px) * 4
      const value = Math.round(light * (Math.abs(v) < 0.16 ? 0.81 : v < 0 ? 0.86 : 1))
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value
    }
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

// 果樹の種類は植生図から確定できないため、剪定した樹冠を概形で表す。
export const createOrchardTreeGeometry = (distant = false) => {
  const parts: BufferGeometry[] = []
  const branch = (a: Vector3, b: Vector3, radius: number) => {
    const direction = b.clone().sub(a)
    const wood = new CylinderGeometry(radius * 0.64, radius, direction.length(), distant ? 4 : 6, 1, true)
    wood.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()))
    wood.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    parts.push(colored(wood, '#65513a'))
  }
  branch(new Vector3(0, -0.15, 0), new Vector3(0.06, 1.35, 0), 0.16)
  const foliage = (x: number, y: number, z: number, sx: number, sy: number, sz: number, seed: number, detail: number) => {
    const leaf = distant ? new IcosahedronGeometry(1, 0) : new SphereGeometry(1, detail ? 10 : 5, detail ? 6 : 3)
    const pos = leaf.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i)
      const r = 1 + Math.sin(vx * 9 + vz * 7 + seed) * 0.13 + Math.sin(vy * 8 - vz * 6 + seed) * 0.09
      pos.setXYZ(i, vx * r, vy * r, vz * r)
    }
    leaf.scale(sx, sy, sz)
    leaf.rotateY(seed * 1.37)
    leaf.translate(x, y, z)
    const g = colored(leaf, ['#587333', '#68813b', '#4e6c30'][seed % 3])
    const colors = g.getAttribute('color'), vertices = g.getAttribute('position')
    for (let i = 0; i < colors.count; i++) {
      const brightness = Math.max(0.62, Math.min(1.18, 0.90 + (vertices.getY(i) - y) / sy * 0.23))
      colors.setXYZ(i, colors.getX(i) * brightness, colors.getY(i) * brightness, colors.getZ(i) * brightness)
    }
    parts.push(g)
  }
  const clusters = distant ? 3 : 5
  for (let i = 0; i < clusters; i++) {
    const angle = i * Math.PI * 2 / clusters + 0.25
    const x = Math.cos(angle) * 0.73, z = Math.sin(angle) * 0.73
    const y = 1.85 + (i % 3) * 0.12
    if (!distant) branch(new Vector3(0.04, 0.82 + (i % 2) * 0.18, 0), new Vector3(x, y, z), 0.075)
    foliage(x, y, z, 0.84 + (i % 2) * 0.12, 0.76 + (i % 3) * 0.08, 0.84, i, distant ? 0 : 1)

  }
  if (!distant) {
    const positions: number[] = [], colors: number[] = [], uv: number[] = []
    const palette = [new Color('#637d37'), new Color('#758943'), new Color('#526e30')]
    for (let cluster = 0; cluster < 28; cluster++) {
      const angle = cluster * 2.39996, radius = 0.90 + 0.19 * Math.sin(cluster * 3.7)
      const center = new Vector3(Math.cos(angle) * radius, 1.7 + (cluster % 7) * 0.15, Math.sin(angle) * radius)
      for (let j = 0; j < 4; j++) {
        const heading = angle + (j - 1.5) * 0.72
        const forward = new Vector3(Math.cos(heading), 0.18 + (j % 2) * 0.32, Math.sin(heading))
        const side = new Vector3(-Math.sin(heading), 0, Math.cos(heading))
        const tip = center.clone().addScaledVector(forward, 0.18 + (j % 3) * 0.035)
        const mid = center.clone().lerp(tip, 0.47)
        const left = mid.clone().addScaledVector(side, 0.045), right = mid.clone().addScaledVector(side, -0.045)
        const ridge = mid.clone().add(new Vector3(0, 0.022, 0))
        const color = palette[(cluster + j) % palette.length]
        for (const v of [center, left, ridge, left, tip, ridge, tip, right, ridge, right, center, ridge]) {
          positions.push(v.x, v.y, v.z); colors.push(color.r, color.g, color.b); uv.push(0.5, 0.5)
        }
      }
    }
    const leaves = new BufferGeometry()
    leaves.setAttribute('position', new Float32BufferAttribute(positions, 3))
    leaves.setAttribute('color', new Float32BufferAttribute(colors, 3))
    leaves.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    leaves.computeVertexNormals()
    parts.push(leaves)
  }
  const merged = mergeGeometries(parts)
  parts.forEach(g => g.dispose())
  if (!merged) throw new Error('果樹の形状を結合できません')
  return merged
}

export const createMappedShrubGeometry = () => {
  const parts: BufferGeometry[] = []
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, leaf = new IcosahedronGeometry(1, 0)
    leaf.scale(0.48, 0.43 + (i % 2) * 0.15, 0.48)
    leaf.translate(Math.cos(a) * 0.34, 0.40, Math.sin(a) * 0.34)
    parts.push(colored(leaf, i % 2 ? '#627c37' : '#506a30'))
  }
  const merged = mergeGeometries(parts)
  parts.forEach(g => g.dispose())
  if (!merged) throw new Error('低木の形状を結合できません')
  return merged
}

export const createBambooGeometry = () => {
  const parts: BufferGeometry[] = []
  const leafPositions: number[] = [], leafColors: number[] = [], leafUv: number[] = []
  const leafPalette = [new Color('#557b31'), new Color('#718c3c'), new Color('#496e29')]
  const segment = (a: Vector3, b: Vector3, radius: number, color: string) => {
    const direction = b.clone().sub(a)
    const stem = new CylinderGeometry(radius * 0.88, radius, direction.length(), 5, 1, true)
    stem.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()))
    stem.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    parts.push(colored(stem, color))
  }
  const blade = (base: Vector3, angle: number, length: number, color: Color) => {
    const dx = Math.cos(angle), dz = Math.sin(angle)
    const middle = base.clone().add(new Vector3(dx * length * 0.47, 0.04, dz * length * 0.47))
    const left = middle.clone().add(new Vector3(-dz * 0.075, 0, dx * 0.075))
    const right = middle.clone().add(new Vector3(dz * 0.075, 0, -dx * 0.075))
    const ridge = middle.clone().add(new Vector3(0, 0.023, 0))
    const tip = base.clone().add(new Vector3(dx * length, -0.14, dz * length))
    for (const v of [base, left, ridge, base, ridge, right, left, tip, ridge, ridge, tip, right]) {
      leafPositions.push(v.x, v.y, v.z); leafColors.push(color.r, color.g, color.b); leafUv.push(0, 0)
    }
  }
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5
    const base = new Vector3(Math.cos(angle) * 0.62, -0.12, Math.sin(angle) * 0.62)
    const height = 4.2 + (i % 3) * 0.65
    const top = base.clone().add(new Vector3(Math.cos(angle) * 0.38, height, Math.sin(angle) * 0.38))
    segment(base, top, 0.065, i % 2 ? '#79934c' : '#688340')
    for (const t of [0.25, 0.48, 0.70]) {
      const node = base.clone().lerp(top, t)
      segment(node.clone().add(new Vector3(0, -0.025, 0)),
        node.clone().add(new Vector3(0, 0.025, 0)), 0.072 * (1 - t * 0.1), '#a0a65d')
    }
    for (let branch = 0; branch < 3; branch++) {
      const node = base.clone().lerp(top, 0.64 + branch * 0.17)
      for (let leaf = 0; leaf < 4; leaf++) {
        const direction = angle + branch * 2.1 + (leaf - 1.5) * 0.57
        blade(node, direction, 0.62 + (leaf % 2) * 0.20, leafPalette[(i + leaf) % 3])
      }
    }
  }
  const leaves = new BufferGeometry()
  leaves.setAttribute('position', new Float32BufferAttribute(leafPositions, 3))
  leaves.setAttribute('color', new Float32BufferAttribute(leafColors, 3))
  leaves.setAttribute('uv', new Float32BufferAttribute(leafUv, 2))
  leaves.computeVertexNormals()
  parts.push(leaves)
  const merged = mergeGeometries(parts)
  parts.forEach(g => g.dispose())
  if (!merged) throw new Error('竹林の形状を結合できません')
  return merged
}
