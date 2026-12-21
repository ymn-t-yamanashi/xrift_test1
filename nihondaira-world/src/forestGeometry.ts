import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry, SphereGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BROADLEAF_LEAF_UV } from './broadleafSurface'
import { BARK_TEXTURE_HEIGHT_METERS } from './barkSurface'

const variation = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 4.23) * 43758.5453
  return value - Math.floor(value)
}

// 葉群ごとに模様の位置を変え、球面の継ぎ目は周期境界で合わせる。
const shiftBroadleafUvs = (geometry: BufferGeometry, seed: number) => {
  const uv = geometry.getAttribute('uv')
  const u = variation(seed + 153), v = variation(seed + 271)
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (seed % 2 ? 1 : -1) + u, uv.getY(i) + v)
}

// 葉群の下側を暗くし、同じ材質でも枝の重なりを読み取りやすくする。
const shadeCanopy = (geometry: BufferGeometry) => {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal')
  const colors: number[] = []
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const up = Math.max(0, Math.min(1, normal.getY(i) * 0.5 + 0.5))
    const grain = Math.sin(x * 13 + z * 9 + y * 7) * 0.035
    const shade = 0.70 + up * 0.30 + grain
    colors.push(shade * 1.01, shade, shade * 0.98)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

interface BroadleafAnchor { position: number[]; scale: number[]; seed: number }

// 葉群の外側へ小さな枝葉の面を重ね、輪郭に隙間と向きの違いを作る。
export const createBroadleafFringe = (anchors: readonly BroadleafAnchor[]) => {
  const positions: number[] = [], uvs: number[] = []
  const put = (p: Vector3, u: number, v: number) => {
    positions.push(p.x, p.y, p.z); uvs.push(u, v)
  }
  for (const anchor of anchors) {
    const origin = new Vector3(...anchor.position)
    const heading = Math.atan2(origin.z, origin.x)
    for (const side of [-1, 1]) {
      const seed = anchor.seed * 13 + side * 3
      const angle = heading + side * (0.25 + variation(seed) * 0.38)
      const direction = new Vector3(Math.cos(angle), 0.08 + variation(seed + 1) * 0.65, Math.sin(angle)).normalize()
      const local = direction.clone().applyAxisAngle(new Vector3(0, 1, 0), -anchor.seed * 1.37)
      const radius = 1 / Math.hypot(local.x / anchor.scale[0], local.y / anchor.scale[1], local.z / anchor.scale[2])
      const base = origin.clone().addScaledVector(direction, radius * 0.52)
      const tip = base.clone().addScaledVector(direction, radius * (0.68 + variation(seed + 2) * 0.24))
      const across = new Vector3(0, 1, 0).cross(direction).normalize()
        .applyAxisAngle(direction, side * (0.42 + variation(seed + 3) * 0.8))
      const middle = base.clone().lerp(tip, 0.52)
      const width = radius * (0.24 + variation(seed + 4) * 0.12)
      const left = middle.clone().addScaledVector(across, width)
      const right = middle.clone().addScaledVector(across, -width)
      const ridge = middle.clone().add(new Vector3(0, radius * 0.06, 0))
      for (const triangle of [
        [[base, 0.5, 0.12], [left, 0.12, 0.5], [ridge, 0.5, 0.5]],
        [[left, 0.12, 0.5], [tip, 0.5, 0.88], [ridge, 0.5, 0.5]],
        [[tip, 0.5, 0.88], [right, 0.88, 0.5], [ridge, 0.5, 0.5]],
        [[right, 0.88, 0.5], [base, 0.5, 0.12], [ridge, 0.5, 0.5]],
      ] as const) for (const [point, u, v] of triangle) put(point, u, v)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  return geometry
}

export const createTreeWoodGeometry = (includeBranches = true, distant = false, detailed = false) => {
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = []
  const seams: Array<[number, number]> = []
  const addWood = (from: number[], to: number[], base: number, tip: number) => {
    const start = new Vector3(...from), end = new Vector3(...to)
    const direction = end.clone().sub(start).normalize()
    const across = new Vector3(1, 0, 0).cross(direction).normalize()
    const other = direction.clone().cross(across).normalize()
    const first = vertices.length / 3, sides = distant ? 3 : 5
    const rings = [0, 1]
    for (const t of rings) {
      const center = start.clone().lerp(end, t)
      for (let side = 0; side <= sides; side += 1) {
        const radius = base + (tip - base) * t
        const angle = side / sides * Math.PI * 2
        const point = center.clone().addScaledVector(across, Math.cos(angle) * radius)
          .addScaledVector(other, Math.sin(angle) * radius)
        vertices.push(point.x, point.y, point.z)
        uvs.push(side / sides, (from[1] + start.distanceTo(end) * t) / BARK_TEXTURE_HEIGHT_METERS)
      }
      const ringStart = vertices.length / 3 - sides - 1
      seams.push([ringStart, ringStart + sides])
    }
    for (let ring = 0; ring < rings.length - 1; ring += 1) {
      for (let side = 0; side < sides; side += 1) {
        const a = first + ring * (sides + 1) + side, b = a + sides + 1
        indices.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
  }
  // 根張りから梢まで同じ環を共有し、幹の途中に継ぎ目を作らない。
  const fullTrunkRings = [
    [0, -0.22, 0, 0.20], [0.018, 0.24, -0.007, 0.14], [0.03, 1.65, 0.025, 0.09],
    [-0.04, 2.7, 0.02, 0.045], [0.04, 3.05, 0, 0.012],
  ]
  const rootRings = [
    [0, -1.4, 0, 0.12], [0, -0.65, 0, 0.23], fullTrunkRings[0], [0.009, 0, -0.003, 0.17], fullTrunkRings[1],
    [0.024, 0.65, 0.002, 0.125], [0.028, 1.15, 0.015, 0.105], ...fullTrunkRings.slice(2),
  ]
  const trunkRings = detailed && !distant ? rootRings
    : distant ? [fullTrunkRings[0], fullTrunkRings[2], fullTrunkRings[4]] : fullTrunkRings
  const sides = distant ? 4 : detailed ? 30 : 6
  const roots = Array.from({ length: includeBranches ? 6 : 5 }, (_, i) => ({
    angle: i * Math.PI * 2 / (includeBranches ? 6 : 5) + (variation(i + 81) - 0.5) * 0.5,
    width: 0.19 + variation(i + 91) * 0.16,
    reach: (includeBranches ? 0.13 : 0.08) + variation(i + 101) * (includeBranches ? 0.13 : 0.08),
  }))
  for (const [ring, [cx, y, cz, base]] of trunkRings.entries()) {
    const first = vertices.length / 3
    for (let side = 0; side <= sides; side++) {
      const k = side % sides, angle = k / sides * Math.PI * 2
      let radius: number
      if (detailed && !distant) {
        const smoothAngle = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
        const flare = Math.max(0, Math.min(1, (0.55 - y) / 0.77))
          * Math.max(0, Math.min(1, (y + 1.4) / 0.75))
        const root = roots.reduce((sum, r) => sum + r.reach * Math.exp(-((smoothAngle(angle, r.angle) / r.width) ** 2)), 0)
        // 根張りを地中まで連続させ、幹に向けて細くする。
        radius = base * (1 + 0.035 * Math.sin(angle * 3 + y * 1.7) + 0.025 * Math.cos(angle * 5 - y))
          + root * flare * flare
      } else {
        radius = base * (ring === 0 ? 1.45 + variation(k + 41) * 0.85 : 0.96 + variation(k + 41) * 0.12)
      }
      vertices.push(cx + Math.cos(angle) * radius, y, cz + Math.sin(angle) * radius)
      uvs.push(side / sides, y / BARK_TEXTURE_HEIGHT_METERS)
    }
    seams.push([first, first + sides])
    if (ring === 0) continue
    for (let side = 0; side < sides; side++) {
      const b = first + side, a = b - sides - 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  for (let i = 0; includeBranches && i < 6; i += 1) {
    if (distant && i >= 4) continue
    const angle = i * 2.39996
    const y = 1.3 + i * 0.19
    const dx = Math.cos(angle), dz = Math.sin(angle)
    const reach = 0.55 + variation(i + 17) * 0.20
    const fork = [dx * reach * 0.55, y + 0.37, dz * reach * 0.55]
    const tip = [dx * reach, y + 0.75, dz * reach]
    if (distant) addWood([0.02, y, 0.02], tip, 0.052, 0.009)
    else {
      addWood([0.02, y, 0.02], fork, 0.052, 0.027)
      addWood(fork, tip, 0.027, 0.009)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute('normal'), normal = new Vector3(), otherNormal = new Vector3()
  for (const [a, b] of seams) {
    normal.fromBufferAttribute(normals, a).add(otherNormal.fromBufferAttribute(normals, b)).normalize()
    normals.setXYZ(a, normal.x, normal.y, normal.z)
    normals.setXYZ(b, normal.x, normal.y, normal.z)
  }
  return geometry
}

export const createConiferCanopyGeometry = (woodland = false) => {
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = []
  const addVertex = (x: number, y: number, z: number, u: number, v: number) => {
    vertices.push(x, y, z); uvs.push(u, v)
  }
  const tiers = [
    [1.05, 0.96], [1.67, 0.87], [2.30, 0.72],
    [2.94, 0.52], [3.56, 0.26],
  ]
  tiers.forEach(([height, radius], tier) => {
    const branchCount = woodland ? 4 : tier < 4 ? 6 : 5
    for (let branch = 0; branch < branchCount; branch += 1) {
      const seed = tier * 31 + branch
      const angle = branch / branchCount * Math.PI * 2 + tier * 1.71 + variation(seed + 1) * 0.22
      const dx = Math.cos(angle), dz = Math.sin(angle)
      const sx = -dz, sz = dx
      const reach = radius * (0.83 + variation(seed + 7) * 0.25)
      const branchY = height + (variation(seed + 9) - 0.5) * 0.14
      const first = vertices.length / 3
      for (const [t, width, depth] of [[0, 0.08, 0.08], [0.52, 0.49, 0.23], [1, 0.035, 0.025]]) {
        const r = reach * (0.10 + t * 0.90)
        const y = branchY + reach * (0.13 * Math.sin(t * Math.PI) - 0.21 * t)
        const w = width * reach, h = depth * reach
        addVertex(dx * r, y + h, dz * r, t, 1)
        addVertex(dx * r + sx * w, y, dz * r + sz * w, t, 0.65)
        addVertex(dx * r, y - h * 0.55, dz * r, t, 0.2)
        addVertex(dx * r - sx * w, y, dz * r - sz * w, t, 0.65)
      }
      for (let ring = 0; ring < 2; ring += 1) {
        for (let edge = 0; edge < 4; edge += 1) {
          const a = first + ring * 4 + edge, b = first + ring * 4 + (edge + 1) % 4
          indices.push(a, b, a + 4, b, b + 4, a + 4)
        }
      }
      // 枝先に向かって広がる細い葉群を重ね、輪郭に隙間を作る。
      for (const spread of woodland ? [0] : [-0.65, 0, 0.65]) {
        const direction = angle + spread
        const fx = Math.cos(direction), fz = Math.sin(direction)
        const baseX = dx * reach * 0.70, baseZ = dz * reach * 0.70
        const baseY = branchY - reach * 0.12
        const length = reach * (0.38 + variation(seed * 3 + Math.round((spread + 1) * 10)) * 0.09)
        const tipY = baseY - reach * (0.03 + Math.abs(spread) * 0.05)
        const middleX = baseX + fx * length * 0.50, middleZ = baseZ + fz * length * 0.50
        const middleY = (baseY + tipY) / 2 + reach * 0.045
        const width = reach * 0.065, start = vertices.length / 3
        addVertex(baseX, baseY, baseZ, 0, 0.5)
        addVertex(middleX - fz * width, middleY, middleZ + fx * width, 0.5, 0)
        addVertex(middleX, middleY + reach * 0.035, middleZ, 0.5, 0.5)
        addVertex(middleX + fz * width, middleY, middleZ - fx * width, 0.5, 1)
        addVertex(baseX + fx * length, tipY, baseZ + fz * length, 1, 0.5)
        indices.push(start, start + 1, start + 2, start + 1, start + 4, start + 2,
          start + 4, start + 3, start + 2, start + 3, start, start + 2)
      }
    }
  })
  // 枝の付け根を不規則な葉群でつなぐ。
  const first = vertices.length / 3, segments = woodland ? 8 : 10
  const coreRings = [
    [1.10, 0.35], [1.36, 0.60], [1.62, 0.53], [1.91, 0.55],
    [2.20, 0.44], [2.50, 0.45], [2.79, 0.32], [3.10, 0.33],
    [3.40, 0.20], [3.67, 0.15], [4.08, 0.005],
  ]
  const core = woodland ? coreRings.filter((_, index) => index % 2 === 0) : coreRings
  core.forEach(([height, radius], ring) => {
    for (let segment = 0; segment <= segments; segment += 1) {
      const angle = segment / segments * Math.PI * 2
      const wave = Math.sin(angle * 3 + ring * 0.8)
      const r = radius * 0.82 * (1 + wave * 0.15 + Math.sin(angle * 5 - ring) * 0.06)
      addVertex(Math.cos(angle) * r, height + wave * radius * 0.07,
        Math.sin(angle) * r, segment / segments, height / 4.08)
    }
  })
  for (let ring = 0; ring < core.length - 1; ring += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const a = first + ring * (segments + 1) + segment, b = a + segments + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return shadeCanopy(geometry)
}

export const createBroadleafCanopyGeometry = (woodland = false) => {
  const parts: BufferGeometry[] = []
  const leafAnchors: BroadleafAnchor[] = []
  const addLobe = (position: number[], scale: number[], seed: number, small: boolean) => {
    if (!small) leafAnchors.push({ position, scale, seed })
    const geometry = small ? new IcosahedronGeometry(1, 0) : new SphereGeometry(1, woodland ? 5 : 6, woodland ? 3 : 4)
    const positions = geometry.getAttribute('position')
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
      const rough = 1 + Math.sin(x * 7 + z * 5 + seed) * 0.12 + Math.sin(y * 6 - z * 4 + seed) * 0.08
      positions.setXYZ(i, x * rough, y * rough, z * rough)
    }
    geometry.computeVertexNormals()
    shiftBroadleafUvs(geometry, seed)
    geometry.scale(scale[0], scale[1], scale[2])
    geometry.rotateY(seed * 1.37)
    geometry.translate(position[0], position[1], position[2])
    // 小葉群と主葉群を同じ属性構成で結合する。
    const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry
    if (nonIndexed !== geometry) geometry.dispose()
    parts.push(nonIndexed)
  }
  addLobe([0, 2.65, 0], [0.78, 0.56, 0.77], 1, false)
  for (let i = 0; i < (woodland ? 6 : 8); i += 1) {
    const angle = i * 2.39996
    const radius = 0.62 + variation(i + 6) * 0.27
    const y = 2.02 + i * 0.105
    addLobe([Math.cos(angle) * radius, y, Math.sin(angle) * radius],
      [0.45 + variation(i + 9) * 0.17, 0.30 + variation(i + 11) * 0.16, 0.47], i + 3, false)
  }
  for (let i = 0; i < (woodland ? 2 : 5); i += 1) {
    const angle = i * 2.39996
    const radius = 0.87 + variation(i + 25) * 0.25
    const y = 1.94 + variation(i + 41) * 1.05
    addLobe([Math.cos(angle) * radius, y, Math.sin(angle) * radius],
      [0.20 + variation(i + 29) * 0.12, 0.18, 0.23], i + 20, true)
  }
  parts.push(createBroadleafFringe(leafAnchors.slice(1)))
  const leafVertices: number[] = [], leafUvs: number[] = []
  const addLeafVertex = (v: Vector3) => {
    leafVertices.push(v.x, v.y, v.z); leafUvs.push(BROADLEAF_LEAF_UV, BROADLEAF_LEAF_UV)
  }
  for (let cluster = 0; cluster < (woodland ? 7 : 16); cluster += 1) {
    const anchor = leafAnchors[cluster % leafAnchors.length]
    const origin = new Vector3(...anchor.position)
    const angle = Math.atan2(origin.z, origin.x) + (variation(cluster + 71) - 0.5) * 1.1
    const direction = new Vector3(Math.cos(angle), 0.35 + variation(cluster + 81) * 0.9, Math.sin(angle)).normalize()
    if (cluster === 0) direction.set(0.1, 1, 0.1).normalize()
    const local = direction.clone().applyAxisAngle(new Vector3(0, 1, 0), -anchor.seed * 1.37)
    const radius = 1 / Math.hypot(local.x / anchor.scale[0], local.y / anchor.scale[1], local.z / anchor.scale[2])
    // 葉の付け根を葉群の内側に置き、輪郭で葉だけが浮くのを防ぐ。
    const center = origin.addScaledVector(direction, radius * (0.66 + variation(cluster + 87) * 0.10))
    for (let leaf = 0; leaf < 3; leaf += 1) {
      const direction = angle + (leaf - 1) * 0.8
      const forward = new Vector3(Math.cos(direction), 0.22 + variation(cluster * 3 + leaf + 91) * 0.5, Math.sin(direction)).normalize()
      const across = new Vector3(-Math.sin(direction), 0, Math.cos(direction))
      const base = center.clone().addScaledVector(forward, 0.02)
      const tip = center.clone().addScaledVector(forward, 0.13 + variation(cluster * 3 + leaf + 121) * 0.10)
      const middle = base.clone().lerp(tip, 0.52)
      const left = middle.clone().addScaledVector(across, 0.055)
      const right = middle.clone().addScaledVector(across, -0.055)
      const ridge = middle.clone().add(new Vector3(0, 0.025, 0))
      for (const [a, b, c] of [[base, left, ridge], [left, tip, ridge], [tip, right, ridge], [right, base, ridge]]) {
        addLeafVertex(a); addLeafVertex(b); addLeafVertex(c)
      }
    }
  }
  const leaves = new BufferGeometry()
  leaves.setAttribute('position', new Float32BufferAttribute(leafVertices, 3))
  leaves.setAttribute('uv', new Float32BufferAttribute(leafUvs, 2))
  leaves.computeVertexNormals()
  parts.push(leaves)
  const geometry = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  if (!geometry) throw new Error('広葉樹ジオメトリを結合できません')
  return shadeCanopy(geometry)
}

// 遠方では枝先を葉群の輪郭にまとめる。
export const createDistantConiferCanopyGeometry = () => {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const tiers = [[1.05, 0.96], [1.67, 0.87], [2.30, 0.72], [2.94, 0.52], [3.56, 0.26]]
  const segments = 8
  type Ring = { height: number; radius: number; tier: number; tips: boolean }
  const rings: Ring[] = [{ height: 0.91, radius: 0.25, tier: 0, tips: false }]
  tiers.forEach(([height, radius], tier) => {
    rings.push({ height, radius, tier, tips: true })
    rings.push(tier === tiers.length - 1
      ? { height: 4.08, radius: 0.005, tier: tier + 1, tips: false }
      : { height: height + 0.29, radius: radius * 0.47, tier: tier + 1, tips: false })
  })
  // 枝先と中心部を連続した面でつなぎ、段の間に樹冠の切れ目を作らない。
  rings.forEach(({ height, radius, tier, tips }, ring) => {
    for (let side = 0; side <= segments; side += 1) {
      const index = side % segments
      const angle = side / segments * Math.PI * 2 + tier * 0.41
        + (variation(tier * 19 + index + 91) - 0.5) * 0.26
      const rough = variation(tier * 31 + index + 7)
      const branch = rough > 0.42
      const wind = Math.cos(angle + 0.8) * 0.12
      const reach = (tips ? (branch ? 0.89 + rough * 0.24 : 0.55 + rough * 0.23) : 0.85 + rough * 0.25) + wind
      const tip = branch ? -0.08 - rough * 0.15 : 0.04 + rough * 0.12
      const y = height + (tips ? tip * radius : ring > 0 && ring < rings.length - 1 ? (rough - 0.5) * radius * 0.18 : 0)
      const lean = (height / 4.08) ** 2
      const r = radius * reach
      positions.push(Math.cos(angle) * r + lean * 0.12, y, Math.sin(angle) * r - lean * 0.055)
      uvs.push(side / segments, height / 4.08)
    }
    if (ring === 0) return
    for (let side = 0; side < segments; side += 1) {
      const a = (ring - 1) * (segments + 1) + side, b = a + segments + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return shadeCanopy(geometry)
}

export const createDistantBroadleafCanopyGeometry = (variant = 0) => {
  const parts: BufferGeometry[] = []
  const anchors: BroadleafAnchor[] = []
  const addLobe = (position: number[], scale: number[], seed: number) => {
    anchors.push({ position, scale, seed })
    const geometry = new IcosahedronGeometry(1, 0)
    const positions = geometry.getAttribute('position')
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
      const rough = 1 + Math.sin(x * 7 + z * 5 + seed) * 0.12 + Math.sin(y * 6 - z * 4 + seed) * 0.08
      positions.setXYZ(i, x * rough, y * rough, z * rough)
    }
    // 遠景の葉群を面ごとの角張った陰影にせず、葉群全体の法線を使う。
    const normals = geometry.getAttribute('normal')
    const direction = new Vector3()
    for (let i = 0; i < positions.count; i += 1) {
      direction.set(positions.getX(i), positions.getY(i), positions.getZ(i)).normalize()
      normals.setXYZ(i, direction.x, direction.y, direction.z)
    }
    shiftBroadleafUvs(geometry, seed)
    geometry.scale(scale[0], scale[1], scale[2])
    geometry.rotateY(seed * 1.37)
    geometry.translate(position[0], position[1], position[2])
    parts.push(geometry)
  }
  // 林内の遠景でも、枝の張り方と梢の偏りを樹形ごとに変える。
  const variantAngle = variant * 2.1
  const leanX = variant ? Math.cos(variantAngle) * 0.19 : 0
  const leanZ = variant ? Math.sin(variantAngle) * 0.19 : 0
  addLobe([leanX, 2.65, leanZ], [0.78, 0.56, 0.77], 1 + variant * 13)
  for (let i = 0; i < 6; i += 1) {
    const seed = i + variant * 29
    const angle = i * 2.39996 + (variant ? (variation(seed + 31) - 0.5) * 0.65 : 0)
    const radius = 0.70 + variation(seed + 6) * 0.30
    const y = 2.02 + i * 0.105 + (variant ? (variation(seed + 17) - 0.5) * 0.24 : 0)
    addLobe([Math.cos(angle) * radius + leanX * 0.4, y, Math.sin(angle) * radius + leanZ * 0.4],
      [0.45 + variation(seed + 9) * 0.17, 0.30 + variation(seed + 11) * 0.16, 0.47], seed + 3)
  }
  parts.push(createBroadleafFringe(anchors.slice(1)))
  const geometry = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  if (!geometry) throw new Error('遠方の広葉樹冠を結合できません')
  return shadeCanopy(geometry)
}
