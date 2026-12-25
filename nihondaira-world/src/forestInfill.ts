import { Color, CylinderGeometry, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createDistantBroadleafCanopyGeometry, createDistantConiferCanopyGeometry } from './forestGeometry'
import { getForestLandUseCoverage } from './landUseTint'
import { getFarmlandInfluence } from './farmland'
import { getVegetationKind, isMappedForest, isNearNonForestVegetation } from './vegetationMap'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementGrid, getTerrainPlacementHeight } from './terrainPlacement'
import type { RoadPoint } from './route'
import { isOuterCanopyCovered } from './aerialCanopy'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

export const FOREST_INFILL_SPACING = 10
export const FOREST_INFILL_MIN_DISTANCE = 25
export const FOREST_INFILL_MAX_DISTANCE = 300
export const DISTANT_WOODLAND_DRAW_DISTANCE = 380
export const FOREST_INFILL_NEAR_LIMIT = 75
export const DISTANT_BROADLEAF_VARIANT_COUNT = 3

const random = (x: number, z: number, seed: number) => {
  let value = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d) ^ Math.imul(seed, 0x165667b1)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

// 樹木の位置から樹形を決め、再配置や再描画でも同じ形を使う。
export const getDistantBroadleafVariant = (x: number, z: number) =>
  Math.floor(random(Math.floor(x / 10), Math.floor(z / 10), 11) * DISTANT_BROADLEAF_VARIANT_COUNT)

export interface ForestInfillTree {
  x: number; y: number; z: number; scale: [number, number, number]
  yaw: number; species: 'broadleaf' | 'conifer'; shade: number; near: boolean; canopyTint?: number
}

// 公開土地利用の森林域を優先し、道路近傍の既存樹木から山側へ林冠をつなぐ。
const createForestInfillSteps = function* (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  existing: readonly { x: number; z: number }[],
  canPlace: (x: number, y: number, z: number, scale: number) => boolean = () => true,
): Generator<void, ForestInfillTree[], undefined> {
  const grid = getTerrainPlacementGrid(points), spacing = FOREST_INFILL_SPACING
  const trees: ForestInfillTree[] = []
  const occupied = new Map<string, { x: number; z: number }[]>()
  const cell = 6
  const insert = (x: number, z: number) => {
    const key = `${Math.floor(x / cell)}:${Math.floor(z / cell)}`
    const entries = occupied.get(key)
    if (entries) entries.push({ x, z })
    else occupied.set(key, [{ x, z }])
  }
  const clear = (x: number, z: number) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell)
    for (let a = cx - 1; a <= cx + 1; a += 1) for (let b = cz - 1; b <= cz + 1; b += 1) {
      for (const tree of occupied.get(`${a}:${b}`) ?? []) if (Math.hypot(x - tree.x, z - tree.z) < cell) return false
    }
    return true
  }
  existing.forEach(({ x, z }) => insert(x, z))
  const maxX = grid.minX + grid.cellsX * grid.stepX, maxZ = grid.minZ + grid.cellsZ * grid.stepZ
  for (let row = Math.floor(grid.minZ / spacing); row <= Math.floor(maxZ / spacing); row += 1) {
    yield
    for (let col = Math.floor(grid.minX / spacing); col <= Math.floor(maxX / spacing); col += 1) {
      const x = (col + 0.5 + (random(col, row, 1) - 0.5) * 0.85) * spacing
      const z = (row + 0.5 + (random(col, row, 2) - 0.5) * 0.85) * spacing
      if (x < grid.minX + 2 || x > maxX - 2 || z < grid.minZ + 2 || z > maxZ - 2) continue
      if (random(col, row, 12) < getFarmlandInfluence(x, z)) continue
      const mapped = getVegetationKind(x, z)
      const coverage = mapped === null ? getForestLandUseCoverage(x, z) : isMappedForest(mapped) ? 1 : 0
      if (coverage < 0.72 || random(col, row, 3) > coverage * 0.94) continue
      const projection = getNearestRouteProjection(x, z, points, index)
      if (isOuterCanopyCovered(projection.nearestDistanceMeters, projection.signedLateralDistance)) continue
      if (projection.nearestDistance < FOREST_INFILL_MIN_DISTANCE
        || projection.nearestDistance > FOREST_INFILL_MAX_DISTANCE || !clear(x, z)) continue
      // 既存の山側林内樹木と重なる境界は徐々に密度を増やす。
      const blend = Math.min(1, (projection.nearestDistance - FOREST_INFILL_MIN_DISTANCE) / 25)
      if (random(col, row, 4) > blend) continue
      const ground = getTerrainHeight(x, z, points, index)
      const y = getTerrainPlacementHeight(x, z, points, index, ground)
      const species = mapped === 'C' ? 'conifer' : mapped === 'F' ? 'broadleaf'
        : random(Math.floor(col / 4), Math.floor(row / 4), 5) < 0.25 ? 'conifer' : 'broadleaf'
      const near = projection.nearestDistance < FOREST_INFILL_NEAR_LIMIT
      const width = near ? 2.4 + random(col, row, 6) * 0.75 : 3.6 + random(col, row, 6) * 1.15
      if (isNearNonForestVegetation(x, z, width * 0.6)) continue
      if (!canPlace(x, y, z, width)) continue
      trees.push({ x, y, z, species, near, scale: [width, near ? width : 2.9 + random(col, row, 7) * 1.45, width * (0.83 + random(col, row, 8) * 0.17)],
        yaw: random(col, row, 9) * Math.PI * 2, shade: 0.80 + random(col, row, 10) * 0.20 })
      insert(x, z)
    }
  }
  return trees
}

export const createForestInfill = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  existing: readonly { x: number; z: number }[],
  canPlace: (x: number, y: number, z: number, scale: number) => boolean = () => true,
) => finishIncrementalBuild(createForestInfillSteps(points, index, existing, canPlace))

export const createForestInfillInSlices = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode,
  existing: readonly { x: number; z: number }[],
  canPlace: (x: number, y: number, z: number, scale: number) => boolean = () => true,
  options: { maxSliceMs?: number; signal?: AbortSignal } = {},
) => runIncrementalBuild(createForestInfillSteps(points, index, existing, canPlace), options)

// 遠景用の樹冠と幹を一つの共有形状にまとめる。
export const createDistantWoodlandGeometry = (species: 'broadleaf' | 'conifer', variant = 0) => {
  const canopy = species === 'conifer' ? createDistantConiferCanopyGeometry() : createDistantBroadleafCanopyGeometry(variant)
  const crown = canopy.index ? canopy.toNonIndexed() : canopy
  const crownColor = new Color(species === 'conifer' ? '#435e35' : '#526c3d')
  const colors = crown.getAttribute('color')
  for (let i = 0; i < colors.count; i += 1) {
    colors.setXYZ(i, colors.getX(i) * crownColor.r, colors.getY(i) * crownColor.g, colors.getZ(i) * crownColor.b)
  }
  const trunkSource = new CylinderGeometry(0.055, 0.14, 2.8, 5, 1)
  trunkSource.translate(0, 1.15, 0)
  const trunk = trunkSource.toNonIndexed()
  const bark = new Color('#554335')
  const trunkColors: number[] = []
  for (let i = 0; i < trunk.getAttribute('position').count; i += 1) trunkColors.push(bark.r, bark.g, bark.b)
  trunk.setAttribute('color', new Float32BufferAttribute(trunkColors, 3))
  const geometry = mergeGeometries([crown, trunk])
  if (crown !== canopy) crown.dispose()
  canopy.dispose(); trunk.dispose(); trunkSource.dispose()
  if (!geometry) throw new Error('遠景樹木を結合できません')
  return geometry
}

// 遠景の葉群に共通の細かな明暗を加える。周期境界を共有して繰り返しを抑える。
export const createDistantWoodlandTexture = () => {
  const size = 128, pixels = new Uint8Array(size * size * 4)
  const noise = (x: number, y: number, period: number, seed: number) => {
    const px = x * period, py = y * period, ix = Math.floor(px), iy = Math.floor(py)
    const smooth = (t: number) => t * t * (3 - 2 * t)
    const u = smooth(px - ix), v = smooth(py - iy)
    const at = (a: number, b: number) => random((a + period) % period, (b + period) % period, seed)
    return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v)
      + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v
  }
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size
    const shade = Math.round(255 * (0.67 + noise(u, v, 8, 21) * 0.13
      + noise(u, v, 24, 22) * 0.12 + noise(u, v, 56, 23) * 0.08))
    const i = (y * size + x) * 4
    pixels.set([shade, shade, shade, 255], i)
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

// 近景の葉群に小さな葉と葉脈の明暗を付ける。画像の端でも葉をつなぐ。
export const createNearWoodlandTexture = () => {
  const size = 128, shades = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    shades[y * size + x] = 0.62 + random(x, y, 51) * 0.10
  }
  for (let leaf = 0; leaf < 1050; leaf++) {
    const x = random(leaf, 1, 52) * size, y = random(leaf, 2, 52) * size
    const angle = random(leaf, 3, 52) * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle)
    const length = 2.0 + random(leaf, 4, 52) * 3.1, width = 0.8 + random(leaf, 5, 52) * 1.2
    const shade = 0.76 + random(leaf, 6, 52) * 0.24
    const radius = Math.ceil(length + 1)
    for (let py = Math.floor(y) - radius; py <= Math.ceil(y) + radius; py++)
      for (let px = Math.floor(x) - radius; px <= Math.ceil(x) + radius; px++) {
        const dx = px + 0.5 - x, dy = py + 0.5 - y
        const along = (dx * c + dy * s) / length, across = (-dx * s + dy * c) / width
        const radiusSquared = along * along + across * across
        if (radiusSquared >= 1) continue
        const index = ((py % size + size) % size) * size + (px % size + size) % size
        const vein = Math.abs(across) < 0.16 ? 0.08 : 0
        shades[index] = shade * (0.83 + (1 - radiusSquared) * 0.17) - vein
      }
  }
  const pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < shades.length; i++) {
    const value = Math.round(Math.min(1, Math.max(0, shades[i])) * 255)
    pixels.set([value, value, value, 255], i * 4)
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true; texture.needsUpdate = true
  return texture
}
