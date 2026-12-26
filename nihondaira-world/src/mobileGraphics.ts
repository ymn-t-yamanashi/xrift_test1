import { BufferAttribute, BufferGeometry, DataUtils, Float16BufferAttribute, InstancedBufferGeometry, Vector3, type Material, type Mesh, type Object3D, type Texture } from 'three'
import { getRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import type { RoadPoint } from './route'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

export const MOBILE_WORLD_GPU_BUDGET_BYTES = 60_000_000
export const ROAD_OCCLUSION_MAX_DISTANCE_METERS = 700
export const MOBILE_TEXTURE_MAX_SIZE = 96
type MobileGraphicsEstimate = {
  geometryBytes: number; instanceBytes: number; textureBytes: number; totalBytes: number
  sourceCpuBytesReleased: number; sourceTextureCpuBytesRetainedEstimate: number
  sourceTextureCpuBytesReleasedEstimate: number; geometryBreakdown: Record<string, number>
}
const mobileGraphicsEstimates = new Map<Object3D, MobileGraphicsEstimate>()
export const getMobileGraphicsEstimate = () => {
  if (!mobileGraphicsEstimates.size) return undefined
  const estimates = [...mobileGraphicsEstimates.values()]
  const geometryBreakdown: Record<string, number> = {}
  for (const estimate of estimates) for (const [name, bytes] of Object.entries(estimate.geometryBreakdown))
    geometryBreakdown[name] = (geometryBreakdown[name] ?? 0) + bytes
  const geometryBytes = estimates.reduce((total, estimate) => total + estimate.geometryBytes, 0)
  const instanceBytes = estimates.reduce((total, estimate) => total + estimate.instanceBytes, 0)
  const textureBytes = estimates.reduce((total, estimate) => total + estimate.textureBytes, 0)
  return {
    geometryBytes, instanceBytes, textureBytes, totalBytes: geometryBytes + instanceBytes + textureBytes,
    sourceCpuBytesReleased: estimates.reduce((total, estimate) => total + estimate.sourceCpuBytesReleased, 0),
    sourceTextureCpuBytesRetainedEstimate: estimates.reduce((total, estimate) => total + estimate.sourceTextureCpuBytesRetainedEstimate, 0),
    sourceTextureCpuBytesReleasedEstimate: estimates.reduce((total, estimate) => total + estimate.sourceTextureCpuBytesReleasedEstimate, 0),
    geometryBreakdown,
  }
}
const releasedMobileCpuBuffers = new WeakSet<object>()

const releaseSourceBuffers = (sources: readonly BufferGeometry[], retainedBuffers: ReadonlySet<object>) => {
  const geometries = [...new Set(sources)]
  let total = Math.max(0, ...geometries.map(geometry => Number(geometry.userData.mobileSourceCpuBytesReleased) || 0))
  for (const geometry of geometries) for (const attribute of [...Object.values(geometry.attributes), geometry.index]) {
    const buffer = attribute?.array.buffer
    if (attribute && buffer && !retainedBuffers.has(buffer) && !releasedMobileCpuBuffers.has(buffer)) {
      releasedMobileCpuBuffers.add(buffer)
      total += attribute.array.byteLength
    }
  }
  for (const geometry of geometries) {
    for (const name of Object.keys(geometry.attributes)) geometry.deleteAttribute(name)
    geometry.setIndex(null)
    geometry.userData.mobileSourceCpuBytesReleased = total
  }
  return total
}

// モバイル描画へ複製した後、地形構築だけに使った元バッファを解放する。
export const releaseMobileTerrainSourceBuffers = (...sources: Array<BufferGeometry | null | undefined>) => {
  return releaseSourceBuffers(sources.filter((geometry): geometry is BufferGeometry => !!geometry), new Set())
}

const textureImageBytes = (image: unknown): number => {
  if (Array.isArray(image)) return image.reduce((total, face) => total + textureImageBytes(face), 0)
  if (!image || typeof image !== 'object') return 0
  const source = image as { width?: number; height?: number; data?: unknown }
  if (ArrayBuffer.isView(source.data)) return source.data.byteLength
  return (Number(source.width) || 0) * (Number(source.height) || 0) * 4
}

const estimateTextureBytes = (texture: Texture) => {
  if ((texture as Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) return 0
  const baseBytes = textureImageBytes(texture.image)
  if (!baseBytes) return 0
  const mipmaps = (texture as Texture & { mipmaps?: unknown[] }).mipmaps
  return Math.ceil(baseBytes * (texture.generateMipmaps || (mipmaps?.length ?? 0) > 0 ? 4 / 3 : 1))
}

// 既定では端末を問わず同じメモリ予算を使う。高品質版は比較計測用。
export const usesBudgetGraphics = (quality: 'auto' | 'mobile' | 'full' = 'auto') => quality !== 'full'

function* fitsNormalizedColorSteps(attribute: {
  count: number; itemSize: number; getComponent(index: number, component: number): number
}, checkCancelled: () => void): Generator<void, boolean, undefined> {
  for (let i = 0; i < attribute.count; i++) {
    checkCancelled()
    for (let c = 0; c < attribute.itemSize; c++) {
      const value = attribute.getComponent(i, c)
      if (!Number.isFinite(value) || value < 0 || value > 1) return false
    }
    if ((i + 1) % 2048 === 0) yield
  }
  return true
}

// 区画が元の全頂点配列をGPUへ転送しないよう、参照する頂点だけを複製する。
function* compactGeometrySteps(source: BufferGeometry, checkCancelled: () => void): Generator<void, BufferGeometry, undefined> {
  const index = source.getIndex()
  if (!index) {
    // インスタンス属性を持つ草などの形状は共有を保つ。
    if (source instanceof InstancedBufferGeometry) return source
    const packedNames = ['normal', 'color'].filter(name => source.getAttribute(name)?.array instanceof Float32Array)
    if (!packedNames.length) return source
    const result = new BufferGeometry()
    let completed = false
    try {
      let work = 0
      for (const [name, attribute] of Object.entries(source.attributes)) {
        checkCancelled()
        if (!packedNames.includes(name)) { result.setAttribute(name, attribute); continue }
        const normal = name === 'normal'
        const byteColor = name === 'color' && (yield* fitsNormalizedColorSteps(attribute, checkCancelled))
        const count = attribute.count * attribute.itemSize
        const array = normal ? new Int8Array(count) : byteColor ? new Uint8Array(count) : new Uint16Array(count)
        for (let i = 0; i < attribute.count; i++) {
          checkCancelled()
          for (let c = 0; c < attribute.itemSize; c++) {
            const value = attribute.getComponent(i, c)
            array[i * attribute.itemSize + c] = normal ? Math.round(Math.max(-1, Math.min(1, value)) * 127)
              : byteColor ? Math.round(value * 255) : DataUtils.toHalfFloat(value)
          }
          if (++work % 2048 === 0) yield
        }
        result.setAttribute(name, normal || byteColor ? new BufferAttribute(array, attribute.itemSize, true)
          : new Float16BufferAttribute(array, attribute.itemSize))
      }
      result.morphAttributes = source.morphAttributes
      result.morphTargetsRelative = source.morphTargetsRelative
      for (const group of source.groups) result.addGroup(group.start, group.count, group.materialIndex)
      result.setDrawRange(source.drawRange.start, source.drawRange.count)
      result.boundingBox = source.boundingBox?.clone() ?? null
      result.boundingSphere = source.boundingSphere?.clone() ?? null
      completed = true
      return result
    } finally {
      if (!completed) result.dispose()
    }
  }
  const remap = new Map<number, number>()
  for (let i = 0; i < index.count; i++) {
    checkCancelled()
    const old = index.getX(i)
    if (!remap.has(old)) remap.set(old, remap.size)
    if ((i + 1) % 4096 === 0) yield
  }
  const attributes = Object.entries(source.attributes)
  const packed = attributes.some(([name, attr]) =>
    (name === 'normal' || name === 'color') && attr.array instanceof Float32Array)
  if (remap.size === source.getAttribute('position').count && !packed) return source
  const result = new BufferGeometry()
  let completed = false
  try {
    let work = 0
    for (const [name, attribute] of attributes) {
      checkCancelled()
      const count = remap.size * attribute.itemSize
      const normal = name === 'normal' && attribute.array instanceof Float32Array
      const color = name === 'color' && attribute.array instanceof Float32Array
      const byteColor = color && (yield* fitsNormalizedColorSteps(attribute, checkCancelled))
      const array = normal ? new Int8Array(count) : byteColor ? new Uint8Array(count)
        : color ? new Uint16Array(count) : new Float32Array(count)
      for (const [old, next] of remap) {
        checkCancelled()
        for (let c = 0; c < attribute.itemSize; c++) {
          const value = attribute.getComponent(old, c)
          array[next * attribute.itemSize + c] = normal ? Math.round(Math.max(-1, Math.min(1, value)) * 127)
            : byteColor ? Math.round(value * 255) : color ? DataUtils.toHalfFloat(value) : value
        }
        if (++work % 2048 === 0) yield
      }
      result.setAttribute(name, normal || byteColor ? new BufferAttribute(array, attribute.itemSize, true)
        : color ? new Float16BufferAttribute(array, attribute.itemSize) : new BufferAttribute(array, attribute.itemSize, attribute.normalized))
    }
    // Growable JS index arrays would duplicate the index buffer during startup.
    const indices = remap.size <= 65535 ? new Uint16Array(index.count) : new Uint32Array(index.count)
    for (let i = 0; i < index.count; i++) {
      indices[i] = remap.get(index.getX(i))!
      if ((i + 1) % 8192 === 0) yield
    }
    result.setIndex(new BufferAttribute(indices, 1))
    for (const group of source.groups) result.addGroup(group.start, group.count, group.materialIndex)
    result.setDrawRange(source.drawRange.start, source.drawRange.count)
    result.boundingBox = source.boundingBox?.clone() ?? null
    result.boundingSphere = source.boundingSphere?.clone() ?? null
    completed = true
    return result
  } finally {
    if (!completed) result.dispose()
  }
}

export const compactGeometry = (source: BufferGeometry) => finishIncrementalBuild(compactGeometrySteps(source, () => {}))

// 道路視点から地形の裏側に隠れる樹木区画を保守的に判定する。
const makeRoadOcclusion = (points: readonly RoadPoint[], route: RouteSegmentIndexNode, grid: {
  minX: number; minZ: number; stepX: number; stepZ: number; cellsX: number; cellsZ: number
}, minima: Float32Array, gridHeights: Float32Array) => {
  const { cellsX, cellsZ, stepX, stepZ, minX, minZ } = grid
  const vertex = (x: number, z: number) => z * (cellsX + 1) + x
  let lastX = Infinity, lastY = Infinity, lastZ = Infinity, roadView = false
  const height = (x: number, z: number) => {
    const fx = (x - minX) / stepX, fz = (z - minZ) / stepZ
    if (fx < 0 || fz < 0 || fx >= cellsX || fz >= cellsZ) return -Infinity
    const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, a = vertex(ix, iz)
    const b = a + 1, c = a + cellsX + 1, d = c + 1
    return u + v <= 1 ? gridHeights[a] * (1 - u - v) + gridHeights[b] * u + gridHeights[c] * v
      : gridHeights[d] * (u + v - 1) + gridHeights[b] * (1 - v) + gridHeights[c] * (1 - u)
  }
  return (camera: Vector3, bounds: { min: Vector3; max: Vector3 }) => {
    if (camera.x !== lastX || camera.y !== lastY || camera.z !== lastZ) {
      lastX = camera.x; lastY = camera.y; lastZ = camera.z
      const altitude = camera.y - height(camera.x, camera.z)
      roadView = getNearestRouteProjection(camera.x, camera.z, points, route).nearestDistance <= 12
        && altitude >= 0 && altitude <= 4
    }
    if (!roadView) return false
    const min = bounds.min, max = bounds.max, cx = (min.x + max.x) / 2, cz = (min.z + max.z) / 2
    const dx = cx - camera.x, dz = cz - camera.z, distance = Math.hypot(dx, dz)
    if (distance < 60 || distance > ROAD_OCCLUSION_MAX_DISTANCE_METERS) return false
    let blocked = 0
    for (let d = 12; d < distance - 24; d += 12) {
      const t = d / distance, x = camera.x + dx * t, z = camera.z + dz * t
      const y = camera.y + (max.y - camera.y) * t
      // 中心線が遮られない場合は広い範囲の検査を省く。
      if (height(x, z) <= y + 5) { blocked = 0; continue }
      // カメラが次の更新までに動く5mと、区画全体の視線を含む範囲を調べる。
      const pad = 5 * (1 - t)
      const left = Math.floor((camera.x + (min.x - camera.x) * t - pad - minX) / stepX)
      const right = Math.floor((camera.x + (max.x - camera.x) * t + pad - minX) / stepX)
      const top = Math.floor((camera.z + (min.z - camera.z) * t - pad - minZ) / stepZ)
      const bottom = Math.floor((camera.z + (max.z - camera.z) * t + pad - minZ) / stepZ)
      let solid = left >= 0 && top >= 0 && right < cellsX && bottom < cellsZ
      for (let row = top; solid && row <= bottom; row++) for (let col = left; col <= right; col++) {
        if (minima[row * cellsX + col] <= y + pad + 5) { solid = false; break }
      }
      // 道路の切土・路肩の穴を遮蔽物として使わない。
      const radius = Math.hypot((right - left + 1) * stepX, (bottom - top + 1) * stepZ) / 2 + 20
      if (solid && getNearestRouteProjection(x, z, points, route).nearestDistance > radius) {
        if (++blocked >= 3) return true
      } else blocked = 0
    }
    return false
  }
}

type RoadOcclusionGrid = {
  minX: number; minZ: number; stepX: number; stepZ: number; cellsX: number; cellsZ: number
}
type RoadOcclusionFn = ReturnType<typeof makeRoadOcclusion>

// 遮蔽判定が必要とする高さだけを保持し、巨大な地形属性を描画後まで抱えない。
function* createRoadOcclusionSteps(terrain: BufferGeometry, points: readonly RoadPoint[], grid: RoadOcclusionGrid): Generator<void, RoadOcclusionFn, undefined> {
  const p = terrain.getAttribute('position'), route = getRouteSegmentIndex(points)
  const { cellsX, cellsZ, stepX, stepZ, minX, minZ } = grid
  const minima = new Float32Array(cellsX * cellsZ)
  const gridHeights = new Float32Array((cellsX + 1) * (cellsZ + 1))
  const vertex = (x: number, z: number) => z * (cellsX + 1) + x
  for (let z = 0; z <= cellsZ; z++) {
    for (let x = 0; x <= cellsX; x++) {
      gridHeights[vertex(x, z)] = p.getY(vertex(x, z))
      if ((x + 1) % 16 === 0) yield
    }
    yield
  }
  for (let z = 0; z < cellsZ; z++) {
    for (let x = 0; x < cellsX; x++) {
      const a = vertex(x, z)
      minima[z * cellsX + x] = Math.min(gridHeights[a], gridHeights[a + 1], gridHeights[a + cellsX + 1], gridHeights[a + cellsX + 2])
      if ((x + 1) % 16 === 0) yield
    }
    yield
  }
  // 細分点や路肩の低い頂点も含め、格子の下限を求める。
  for (let i = (cellsX + 1) * (cellsZ + 1); i < p.count; i++) {
    const x = Math.floor((p.getX(i) - minX) / stepX), z = Math.floor((p.getZ(i) - minZ) / stepZ)
    if (x >= 0 && z >= 0 && x < cellsX && z < cellsZ) {
      const iCell = z * cellsX + x
      minima[iCell] = Math.min(minima[iCell], p.getY(i))
    }
    if ((i + 1) % 1024 === 0) yield
  }
  return makeRoadOcclusion(points, route, grid, minima, gridHeights)
}

export const createRoadOcclusion = (terrain: BufferGeometry, points: readonly RoadPoint[], grid: RoadOcclusionGrid) =>
  finishIncrementalBuild(createRoadOcclusionSteps(terrain, points, grid))

export const createRoadOcclusionInSlices = (
  terrain: BufferGeometry, points: readonly RoadPoint[], grid: RoadOcclusionGrid,
  options: { maxSliceMs?: number; signal?: AbortSignal; onSliceComplete?: (durationMs: number) => void } = {},
) => runIncrementalBuild(createRoadOcclusionSteps(terrain, points, grid), options)

export type RoadOcclusion = ReturnType<typeof createRoadOcclusion>

export const isOccludedFromAllViews = (
  cameraPositions: readonly Vector3[],
  bounds: { min: Vector3; max: Vector3 },
  roadOcclusion: RoadOcclusion,
  viewCount = cameraPositions.length,
) => {
  const count = Math.min(cameraPositions.length, Math.floor(viewCount))
  if (count <= 0) return false
  for (let i = 0; i < count; i++) if (!roadOcclusion(cameraPositions[i], bounds)) return false
  return true
}

const textureKeys = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'aoMap',
  'emissiveMap', 'displacementMap', 'lightMap', 'specularMap'] as const
type MobileGraphicsPreparation = { estimatedStaticBytes: number; dispose: () => void }

function* resizeRgbaTextureSteps(image: { width: number; height: number; data: Uint8Array }, w: number, h: number): Generator<void, Uint8Array, undefined> {
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0, 0], x0 = Math.floor(x * image.width / w)
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * image.width / w))
      const y0 = Math.floor(y * image.height / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * image.height / h))
      for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++)
        for (let c = 0; c < 4; c++) sum[c] += image.data[(sy * image.width + sx) * 4 + c]
      for (let c = 0; c < 4; c++) data[(y * w + x) * 4 + c] = Math.round(sum[c] / ((x1 - x0) * (y1 - y0)))
    }
    yield
  }
  return data
}

// モバイル専用。描画前に世界所有のテクスチャを縮小し、補助マップと影を省く。
function* prepareMobileGraphicsSteps(root: Object3D, initialSourceCpuBytesReleased = 0,
  options: { restoreFullQualityOnDispose?: boolean } = {}): Generator<void, MobileGraphicsPreparation, undefined> {
  const restoreFullQualityOnDispose = options.restoreFullQualityOnDispose ?? true
  const geometries = new Map<BufferGeometry, BufferGeometry>(), textures = new Set<Texture>(), materials = new Set<Material>()
  const meshes: Array<{ mesh: Mesh; original: BufferGeometry; compact: BufferGeometry; cast: boolean; receive: boolean }> = []
  const releasableSources = new Set<BufferGeometry>()
  const removed: Array<{ material: Material & Record<string, unknown>; key: string; texture: Texture }> = []
  const discardedAuxiliaryTextures = new Set<Texture>(), protectedTextures = new Set<Texture>()
  const sourceTextures = new Set<Texture>(), sourceImageBytes = new Map<object, number>()
  const images = new Map<Texture, { original: Texture['image']; resized: Texture['image'] }>()
  const names = new Map<BufferGeometry, string>()
  let instanceBytes = 0
  const instanceAttributes = new Set<unknown>()
  const objects: Object3D[] = []
  root.traverse(object => objects.push(object))
  for (let objectIndex = 0; objectIndex < objects.length; objectIndex++) {
    const object = objects[objectIndex]
    const sourceGeometries = object.userData.mobileSourceGeometries
    if (Array.isArray(sourceGeometries)) for (const geometry of sourceGeometries)
      if (geometry?.isBufferGeometry) releasableSources.add(geometry)
    const mesh = object as Mesh
    if (!mesh.isMesh) {
      if ((objectIndex + 1) % 16 === 0) yield
      continue
    }
    const instanced = mesh as Mesh & { isInstancedMesh?: boolean; instanceMatrix?: BufferAttribute; instanceColor?: BufferAttribute | null }
    if (instanced.isInstancedMesh) for (const attribute of [instanced.instanceMatrix, instanced.instanceColor]) {
      if (attribute && !instanceAttributes.has(attribute)) { instanceAttributes.add(attribute); instanceBytes += attribute.array.byteLength }
    }
    let compact = geometries.get(mesh.geometry)
    if (!compact) {
      compact = mesh.geometry.userData.preserveMobileGeometry ? mesh.geometry
        : yield* compactGeometrySteps(mesh.geometry, () => {})
      geometries.set(mesh.geometry, compact)
    }
    meshes.push({ mesh, original: mesh.geometry, compact, cast: mesh.castShadow, receive: mesh.receiveShadow })
    if (compact !== mesh.geometry && (mesh.name === 'terrain' || mesh.name.startsWith('forest-canopy-')))
      releasableSources.add(mesh.geometry)
    mesh.castShadow = false; mesh.receiveShadow = false
    mesh.geometry = compact
    if (!names.has(compact)) names.set(compact, mesh.name || mesh.parent?.name || 'その他')
    // LODの遠景形状も一度描画するとGPUに残るため予算へ含める。
    const lod = mesh.userData.mobileLodGeometry as BufferGeometry | undefined
    if (lod?.isBufferGeometry) {
      geometries.set(lod, lod)
      if (!names.has(lod)) names.set(lod, mesh.name || mesh.parent?.name || 'その他')
    }
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material)
    if ((objectIndex + 1) % 16 === 0) yield
  }
  const recordSourceImage = (texture: Texture) => {
    sourceTextures.add(texture)
    const image = texture.image as { width?: number; height?: number; data?: ArrayBufferView } | null
    if (!image || typeof image !== 'object' || sourceImageBytes.has(image)) return
    const data = image.data
    const byteLength = data && ArrayBuffer.isView(data) ? data.byteLength
      : (Number(image.width) || 0) * (Number(image.height) || 0) * 4
    sourceImageBytes.set(image, byteLength)
  }
  let materialIndex = 0
  for (const material of materials) {
    const m = material as Material & Record<string, unknown>
    for (const [key, value] of Object.entries(m)) if ((value as Texture | null)?.isTexture) {
      recordSourceImage(value as Texture)
      if (!(textureKeys as readonly string[]).includes(key)) protectedTextures.add(value as Texture)
    }
    const uniforms = m.uniforms as Record<string, { value?: unknown }> | undefined
    for (const uniform of Object.values(uniforms ?? {})) {
      const texture = uniform?.value as Texture | undefined
      if (texture?.isTexture) { recordSourceImage(texture); protectedTextures.add(texture) }
    }
    for (const key of textureKeys) {
      const texture = m[key] as Texture | null | undefined
      if (!texture?.isTexture) continue
      if (key !== 'map' && key !== 'alphaMap') {
        if (restoreFullQualityOnDispose) removed.push({ material: m, key, texture })
        else discardedAuxiliaryTextures.add(texture)
        m[key] = null; material.needsUpdate = true; continue
      }
      textures.add(texture)
    }
    if (++materialIndex % 4 === 0) yield
  }
  if (!restoreFullQualityOnDispose) for (const texture of discardedAuxiliaryTextures) {
    if (textures.has(texture) || protectedTextures.has(texture)) continue
    texture.dispose()
    texture.image = null
  }
  let geometryBytes = 0
  for (const texture of textures) {
    const image = texture.image as { width: number; height: number; data?: Uint8Array }
    if (!image?.width || !image.height || (texture as Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) {
      yield
      continue
    }
    // 距離標は70枚の文字をまとめた画像なので、文字が潰れないよう元の解像度を保つ。
    const maxSize = texture.name === 'distance-post-atlas' ? 1024
      : texture.name === 'retaining-wall-surface' ? 256 : MOBILE_TEXTURE_MAX_SIZE
    const scale = Math.min(1, maxSize / Math.max(image.width, image.height))
    const w = Math.max(1, Math.floor(image.width * scale)), h = Math.max(1, Math.floor(image.height * scale))
    if (scale < 1) {
      const original = texture.image
      if ((texture as Texture & { isDataTexture?: boolean }).isDataTexture && image.data instanceof Uint8Array
        && image.data.length === image.width * image.height * 4) {
        const data = yield* resizeRgbaTextureSteps(image as { width: number; height: number; data: Uint8Array }, w, h)
        texture.image = { data, width: w, height: h }
      } else if (typeof document !== 'undefined' && !image.data) {
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')
        if (ctx) { ctx.drawImage(image as CanvasImageSource, 0, 0, w, h); texture.image = canvas }
      }
      if (texture.image !== original) {
        if (restoreFullQualityOnDispose) images.set(texture, { original, resized: texture.image })
      }
      texture.needsUpdate = true
    }
    yield
  }
  const accountedTextures = new Set([...textures, ...protectedTextures])
  const textureBytes = [...accountedTextures].reduce((total, texture) => total + estimateTextureBytes(texture), 0)
  const retainedSourceBuffers = new Set<object>()
  for (const geometry of new Set(geometries.values())) for (const attribute of [...Object.values(geometry.attributes), geometry.index]) {
    if (attribute) retainedSourceBuffers.add(attribute.array.buffer)
  }
  const sourceCpuBytesReleased = Math.max(initialSourceCpuBytesReleased,
    releaseSourceBuffers([...releasableSources], retainedSourceBuffers))
  // Meshes now point at the compact copies; release the driver's buffers for replaced sources.
  for (const [source, compact] of geometries) if (source !== compact) source.dispose()
  const retainedSourceImages = new Set<object>()
  for (const texture of sourceTextures) {
    const image = texture.image
    if (image && typeof image === 'object') retainedSourceImages.add(image)
  }
  for (const { original } of images.values()) if (original && typeof original === 'object') retainedSourceImages.add(original)
  const sourceTextureCpuBytesRetainedEstimate = [...sourceImageBytes].reduce((total, [image, bytes]) =>
    total + (retainedSourceImages.has(image) ? bytes : 0), 0)
  const sourceTextureCpuBytesReleasedEstimate = [...sourceImageBytes].reduce((total, [image, bytes]) =>
    total + (retainedSourceImages.has(image) ? 0 : bytes), 0)
  const attributes = new Set<unknown>()
  const geometryBreakdown: Record<string, number> = {}
  for (const geometry of new Set(geometries.values())) {
    for (const attr of [...Object.values(geometry.attributes), geometry.index]) {
      if (attr && !attributes.has(attr)) {
        attributes.add(attr); geometryBytes += attr.array.byteLength
        const name = names.get(geometry) ?? 'その他'
        geometryBreakdown[name] = (geometryBreakdown[name] ?? 0) + attr.array.byteLength
      }
    }
  }
  const estimate: MobileGraphicsEstimate = { geometryBytes, instanceBytes, textureBytes: Math.ceil(textureBytes), totalBytes: Math.ceil(textureBytes + geometryBytes + instanceBytes), sourceCpuBytesReleased,
    sourceTextureCpuBytesRetainedEstimate, sourceTextureCpuBytesReleasedEstimate, geometryBreakdown }
  mobileGraphicsEstimates.set(root, estimate)
  return {
    estimatedStaticBytes: estimate.totalBytes,
    dispose: () => {
      if (mobileGraphicsEstimates.get(root) === estimate) mobileGraphicsEstimates.delete(root)
      for (const { mesh, original, compact, cast, receive } of meshes) {
        if (!releasableSources.has(original)
          && (mesh.geometry === compact || mesh.geometry === mesh.userData.mobileLodGeometry)) mesh.geometry = original
        mesh.castShadow = cast; mesh.receiveShadow = receive
      }
      for (const { material, key, texture } of removed) if (material[key] === null) {
        material[key] = texture; material.needsUpdate = true
      }
      for (const [texture, { original, resized }] of images) if (texture.image === resized) {
        texture.image = original; texture.needsUpdate = true
      }
      for (const [old, compact] of geometries) if (old !== compact) compact.dispose()
    },
  }
}

export const prepareMobileGraphics = (root: Object3D, initialSourceCpuBytesReleased = 0,
  options: { restoreFullQualityOnDispose?: boolean } = {}) =>
  finishIncrementalBuild(prepareMobileGraphicsSteps(root, initialSourceCpuBytesReleased, options))

export const prepareMobileGraphicsInSlices = (root: Object3D, initialSourceCpuBytesReleased = 0, options: {
  restoreFullQualityOnDispose?: boolean; maxSliceMs?: number
} = {}) => {
  const { maxSliceMs = 4, restoreFullQualityOnDispose } = options
  return runIncrementalBuild(prepareMobileGraphicsSteps(root, initialSourceCpuBytesReleased,
    { restoreFullQualityOnDispose }), { maxSliceMs })
}
