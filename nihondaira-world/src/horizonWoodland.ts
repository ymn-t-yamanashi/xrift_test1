import { BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, Object3D, Quaternion, Vector3 } from 'three'
import { getForestLandUseCoverage } from './landUseTint'
import { getHorizonPlacementHeight, getHorizonSeamBounds } from './shizuokaHorizon'
import { HORIZON_GRID as grid } from './shizuokaHorizonData'
import { getRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import type { RoadPoint } from './route'
import type { SpatialInstance } from './spatialInstances'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementGrid, getTerrainPlacementHeight } from './terrainPlacement'
import { isNearNonForestVegetation } from './vegetationMap'
import { createBroadleafFringe } from './forestGeometry'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

// 周辺地形の描画三角形上に森林区分の林冠を配置する。
export const createSurroundingWoodland = (surface: BufferGeometry, points: readonly RoadPoint[]) => {
  const position = surface.getAttribute('position'), triangles = surface.getIndex()
  if (!triangles) return []
  const route = getRouteSegmentIndex(points)
  const instances: SpatialInstance[] = [], transform = new Object3D()
  for (let i = 0; i < triangles.count; i += 3) {
    const a = triangles.getX(i), b = triangles.getX(i + 1), c = triangles.getX(i + 2)
    const ax = position.getX(a), az = position.getZ(a), bx = position.getX(b), bz = position.getZ(b)
    const cx = position.getX(c), cz = position.getZ(c)
    const area = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2
    // 各面の面積に比例させ、細分数で密度が変わらないようにする。
    if (random(i, 0, 31) > Math.min(1, area / HORIZON_WOODLAND_SPACING ** 2)) continue
    const u = Math.sqrt(random(i, 0, 32)), v = random(i, 0, 33)
    const x = (1 - u) * ax + u * (1 - v) * bx + u * v * cx
    const z = (1 - u) * az + u * (1 - v) * bz + u * v * cz
    const y = (1 - u) * position.getY(a) + u * (1 - v) * position.getY(b) + u * v * position.getY(c)
    const coverage = getForestLandUseCoverage(x, z)
    if (y < -70 || coverage < 0.72 || isNearNonForestVegetation(x, z, 5)) continue
    const edge = Math.min(x - grid.minX, grid.minX + (grid.width - 1) * grid.step - x,
      grid.minZ + (grid.height - 1) * grid.step - z)
    const distance = getNearestRouteProjection(x, z, points, route).nearestDistance
    const weight = smooth(edge / 140) * smooth((distance - 300) / 70) * smooth((coverage - 0.65) / 0.3)
    if (random(i, 0, 34) > weight) continue
    const size = 0.8 + random(i, 0, 35) * 0.45
    transform.position.set(x, y - 0.35, z)
    transform.rotation.set(0, random(i, 0, 36) * Math.PI * 2, 0)
    transform.scale.set(size, size * (0.83 + random(i, 0, 37) * 0.3), size)
    transform.updateMatrix()
    const shade = 0.82 + random(i, 0, 38) * 0.24
    instances.push({ matrix: transform.matrix.clone(), color: new Color().setRGB(shade, shade, shade) })
  }
  return instances
}

// 100m森林区分に沿う遠景の林冠。樹木の位置と形は推定値。
export const HORIZON_WOODLAND_SPACING = 16
export const HORIZON_WOODLAND_DRAW_DISTANCE = 1800
const random = (x: number, z: number, seed: number) => {
  let n = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d) ^ Math.imul(seed, 0x165667b1)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const smooth = (n: number) => {
  const t = Math.max(0, Math.min(1, n))
  return t * t * (3 - 2 * t)
}

export const createHorizonWoodland = (points: readonly RoadPoint[]) => {
  const bounds = getHorizonSeamBounds(points), index = getRouteSegmentIndex(points)
  const instances: SpatialInstance[] = [], transform = new Object3D()
  const maxX = grid.minX + (grid.width - 1) * grid.step
  for (let iz = 0; grid.minZ + iz * HORIZON_WOODLAND_SPACING < bounds.z - 40; iz++) {
    for (let ix = 0; grid.minX + ix * HORIZON_WOODLAND_SPACING < maxX; ix++) {
      const x = grid.minX + (ix + 0.5 + (random(ix, iz, 1) - 0.5) * 0.8) * HORIZON_WOODLAND_SPACING
      const z = grid.minZ + (iz + 0.5 + (random(ix, iz, 2) - 0.5) * 0.8) * HORIZON_WOODLAND_SPACING
      const coverage = getForestLandUseCoverage(x, z)
      if (coverage < 0.72) continue
      const edge = Math.min(x - grid.minX, maxX - x, z - grid.minZ)
      const edgeWeight = smooth(edge / 140)
      const distance = z > bounds.z - 380 ? getNearestRouteProjection(x, z, points, index).nearestDistance : Infinity
      const transition = smooth((distance - 300) / 70)
      if (random(ix, iz, 3) > edgeWeight * transition * smooth((coverage - 0.65) / 0.3)) continue
      const y = getHorizonPlacementHeight(x, z, bounds, points, index)
      if (y === null) continue
      const size = 0.8 + random(ix, iz, 4) * 0.45
      transform.position.set(x, y - 0.35, z)
      transform.rotation.set(0, random(ix, iz, 5) * Math.PI * 2, 0)
      transform.scale.set(size, size * (0.83 + random(ix, iz, 6) * 0.3), size)
      transform.updateMatrix()
      const shade = 0.82 + random(ix, iz, 7) * 0.24
      instances.push({ matrix: transform.matrix.clone(), color: new Color().setRGB(shade, shade, shade) })
    }
  }
  return instances
}

// 道路から離れた既存地形にも公開森林区分を反映し、既存樹木との間隔を確保する。
const createTerrainWoodlandSteps = function* (points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  existing: readonly { x: number; z: number }[],
  canPlace: (x: number, y: number, z: number, radius: number) => boolean): Generator<void, SpatialInstance[], undefined> {
  const grid = getTerrainPlacementGrid(points), spacing = HORIZON_WOODLAND_SPACING, clearance = 9
  const maxX = grid.minX + grid.cellsX * grid.stepX, maxZ = grid.minZ + grid.cellsZ * grid.stepZ
  const occupied = new Map<string, { x: number; z: number }[]>()
  const insert = (x: number, z: number) => {
    const key = `${Math.floor(x / clearance)}:${Math.floor(z / clearance)}`
    const cell = occupied.get(key) ?? []
    cell.push({ x, z }); occupied.set(key, cell)
  }
  existing.forEach(({ x, z }) => insert(x, z))
  const clear = (x: number, z: number) => {
    const cx = Math.floor(x / clearance), cz = Math.floor(z / clearance)
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      if ((occupied.get(`${i}:${j}`) ?? []).some(t => Math.hypot(t.x - x, t.z - z) < clearance)) return false
    }
    return true
  }
  const instances: SpatialInstance[] = [], transform = new Object3D()
  for (let iz = 0; grid.minZ + iz * spacing < maxZ; iz++) {
    yield
    for (let ix = 0; grid.minX + ix * spacing < maxX; ix++) {
    const x = grid.minX + (ix + 0.5 + (random(ix, iz, 21) - 0.5) * 0.8) * spacing
    const z = grid.minZ + (iz + 0.5 + (random(ix, iz, 22) - 0.5) * 0.8) * spacing
    const edge = Math.min(x - grid.minX, maxX - x, z - grid.minZ, maxZ - z)
    const coverage = getForestLandUseCoverage(x, z)
    if (edge < 0 || coverage < 0.72 || !clear(x, z) || isNearNonForestVegetation(x, z, 5)) continue
    const ground = getTerrainHeight(x, z, points, index)
    const weight = smooth((ground.distanceToRoad - 300) / 70) * smooth(edge / 60) * smooth((coverage - 0.65) / 0.3)
    if (random(ix, iz, 23) > weight) continue
    const size = 0.8 + random(ix, iz, 24) * 0.45
    const y = getTerrainPlacementHeight(x, z, points, index, ground)
    if (!canPlace(x, y, z, 6 * size)) continue
    transform.position.set(x, y - 0.35, z)
    transform.rotation.set(0, random(ix, iz, 25) * Math.PI * 2, 0)
    transform.scale.set(size * 1.18, size * (0.83 + random(ix, iz, 26) * 0.3), size * 1.18)
    transform.updateMatrix()
    const shade = 0.82 + random(ix, iz, 27) * 0.24
    instances.push({ matrix: transform.matrix.clone(), color: new Color().setRGB(shade, shade, shade) })
    insert(x, z)
    }
  }
  return instances
}

export const createTerrainWoodland = (points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  existing: readonly { x: number; z: number }[],
  canPlace: (x: number, y: number, z: number, radius: number) => boolean) =>
  finishIncrementalBuild(createTerrainWoodlandSteps(points, index, existing, canPlace))

export const createTerrainWoodlandInSlices = (points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  existing: readonly { x: number; z: number }[],
  canPlace: (x: number, y: number, z: number, radius: number) => boolean,
  options: { maxSliceMs?: number; signal?: AbortSignal } = {}) =>
  runIncrementalBuild(createTerrainWoodlandSteps(points, index, existing, canPlace), options)

export const createHorizonWoodlandGeometry = (detailed = false) => {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = []
  const smoothNormals: (Vector3 | null)[] = []
  let lobeIndex = 0
  const add = (source: BufferGeometry, color: string, lobe?: { center: [number, number, number]; radii: [number, number, number] }, preserveUv = false) => {
    const geometry = source.index ? source.toNonIndexed() : source
    const p = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), base = new Color(color)
    // 周期境界を保つため、葉面の回転は90度単位にする。
    const angle = lobeIndex * Math.PI / 2, cos = Math.cos(angle), sin = Math.sin(angle)
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i))
      if (lobe) {
        const u = uv.getX(i) - 0.5, v = uv.getY(i) - 0.5
        uvs.push(0.5 + u * cos - v * sin + lobeIndex * 0.173, 0.5 + u * sin + v * cos + lobeIndex * 0.237)
      } else if (preserveUv) uvs.push(uv.getX(i), uv.getY(i))
      else uvs.push(0.5, 0.5)
      smoothNormals.push(lobe ? new Vector3(
        (p.getX(i) - lobe.center[0]) / lobe.radii[0] ** 2,
        (p.getY(i) - lobe.center[1]) / lobe.radii[1] ** 2,
        (p.getZ(i) - lobe.center[2]) / lobe.radii[2] ** 2,
      ).normalize() : null)
      const light = 0.86 + 0.14 * smooth((p.getY(i) - 4) / 9)
      colors.push(base.r * light, base.g * light, base.b * light)
    }
    if (lobe) lobeIndex++
    if (geometry !== source) geometry.dispose()
    source.dispose()
  }
  if (detailed) {
    add(new CylinderGeometry(0.22, 0.50, 0.85, 7).translate(0, 0.30, 0), '#67563c')
    add(new CylinderGeometry(0.16, 0.22, 5.3, 7).translate(0, 3.30, 0), '#67563c')
  } else add(new CylinderGeometry(0.16, 0.36, 6, 4).translate(0, 3, 0), '#67563c')
  if (detailed) {
    for (const [x, y, z] of [[2.8, 7.4, 1.4], [-2.7, 7.1, -1.2], [0, 9.3, 0], [1.4, 7.7, -2.6], [-1.5, 7.5, 2.5]]) {
      const start = new Vector3(0, 3.3 + y * 0.12, 0), end = new Vector3(x, y, z)
      const direction = end.clone().sub(start), length = direction.length()
      const branch = new CylinderGeometry(0.045, 0.16, length, 5)
      branch.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()))
      const center = start.add(end).multiplyScalar(0.5)
      add(branch.translate(center.x, center.y, center.z), '#67563c')
    }
  }
  const lobe = (small = false) => {
    const geometry = new IcosahedronGeometry(1, detailed ? small ? 1 : 2 : 0)
    if (detailed) {
      const p = geometry.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
        const r = 1 + 0.055 * Math.sin(x * 11 + z * 7) + 0.035 * Math.sin(y * 9 - z * 6)
        p.setXYZ(i, x * r, y * r, z * r)
      }
      geometry.computeVertexNormals()
    }
    return geometry
  }
  add(lobe().scale(5.1, 4.4, 4.6).translate(0, 8.1, 0), '#416337',
    { center: [0, 8.1, 0], radii: [5.1, 4.4, 4.6] })
  add(lobe().scale(3.4, 3.3, 3.6).translate(2.8, 7.4, 1.4), '#496a3c',
    { center: [2.8, 7.4, 1.4], radii: [3.4, 3.3, 3.6] })
  add(lobe().scale(3.4, 3.1, 3.4).translate(-2.7, 7.1, -1.2), '#385831',
    { center: [-2.7, 7.1, -1.2], radii: [3.4, 3.1, 3.4] })
  if (detailed) {
    const crowns = [[3.8, 8.5, 2.5], [-3.7, 8, -2], [0.8, 10.9, 1], [-1.2, 9.8, -2.7], [1.7, 6.5, -2.8], [-1.5, 6.3, 2.7]]
    for (const [x, y, z] of crowns) {
      add(lobe(true).scale(1.7, 1.5, 1.8).translate(x, y, z), '#496a3c',
        { center: [x, y, z], radii: [1.7, 1.5, 1.8] })
    }
    add(createBroadleafFringe(crowns.map((position, seed) => ({ position, scale: [1.7, 1.5, 1.8], seed: seed + 3 }))),
      '#496a3c', undefined, true)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute('normal'), normal = new Vector3()
  smoothNormals.forEach((smoothNormal, i) => {
    if (!smoothNormal) return
    normal.fromBufferAttribute(normals, i).lerp(smoothNormal, detailed ? 1 : 0.8).normalize()
    normals.setXYZ(i, normal.x, normal.y, normal.z)
  })
  return geometry
}
