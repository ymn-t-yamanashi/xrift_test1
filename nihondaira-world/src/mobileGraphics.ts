import { BufferAttribute, BufferGeometry, Vector3, type Material, type Mesh, type Object3D, type Texture } from 'three'
import { createRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import type { RoadPoint } from './route'

export const MOBILE_WORLD_GPU_BUDGET_BYTES = 60_000_000
export const MOBILE_TEXTURE_MAX_SIZE = 128
let mobileGraphicsEstimate: { geometryBytes: number; instanceBytes: number; textureBytes: number; totalBytes: number } | undefined
export const getMobileGraphicsEstimate = () => mobileGraphicsEstimate

// 既定では端末を問わず同じメモリ予算を使う。高品質版は比較計測用。
export const usesBudgetGraphics = (quality: 'auto' | 'mobile' | 'full' = 'auto') => quality !== 'full'

// 区画が元の全頂点配列をGPUへ転送しないよう、参照する頂点だけを複製する。
export const compactGeometry = (source: BufferGeometry) => {
  const index = source.getIndex()
  if (!index) return source
  const remap = new Map<number, number>(), used: number[] = [], indices: number[] = []
  for (let i = 0; i < index.count; i++) {
    const old = index.getX(i)
    let next = remap.get(old)
    if (next === undefined) { next = used.length; remap.set(old, next); used.push(old) }
    indices.push(next)
  }
  if (used.length === source.getAttribute('position').count) return source
  const result = new BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const array = new Float32Array(used.length * attribute.itemSize)
    for (let i = 0; i < used.length; i++) for (let c = 0; c < attribute.itemSize; c++)
      array[i * attribute.itemSize + c] = attribute.getComponent(used[i], c)
    result.setAttribute(name, new BufferAttribute(array, attribute.itemSize, attribute.normalized))
  }
  result.setIndex(indices)
  for (const group of source.groups) result.addGroup(group.start, group.count, group.materialIndex)
  result.setDrawRange(source.drawRange.start, source.drawRange.count)
  result.boundingBox = source.boundingBox?.clone() ?? null
  result.boundingSphere = source.boundingSphere?.clone() ?? null
  return result
}

// 道路近傍の頂点を維持し、離れた地形を世界座標の格子でまとめる。
export const createMobileTerrain = (source: BufferGeometry, points: readonly RoadPoint[], gridSize = 20) => {
  const position = source.getAttribute('position'), index = source.getIndex()
  if (!index || !Number.isFinite(gridSize) || gridSize <= 0) throw new RangeError('地形の設定が不正です')
  source.computeBoundingBox()
  const bounds = source.boundingBox!
  const route = createRouteSegmentIndex(points), buckets = new Map<string, { vertex: number; error: number }>()
  const mapping = new Int32Array(position.count).fill(-1), representatives = new Int32Array(position.count).fill(-1)
  const protectedVertex = new Uint8Array(position.count)
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i)
    if (mapping[v] !== -1) continue
    mapping[v] = v
    const x = position.getX(v), z = position.getZ(v)
    if (x < bounds.min.x + gridSize || x > bounds.max.x - gridSize || z < bounds.min.z + gridSize || z > bounds.max.z - gridSize
      || getNearestRouteProjection(x, z, points, route).nearestDistance <= 40) {
      protectedVertex[v] = 1; continue
    }
    const bx = Math.floor(x / gridSize), bz = Math.floor(z / gridSize), key = bx + ':' + bz
    const error = (x - (bx + 0.5) * gridSize) ** 2 + (z - (bz + 0.5) * gridSize) ** 2
    const bucket = buckets.get(key)
    if (!bucket || error < bucket.error) buckets.set(key, { vertex: v, error })
  }
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i)
    if (representatives[v] !== -1) continue
    const x = position.getX(v), z = position.getZ(v)
    const near = protectedVertex[v] !== 0
    representatives[v] = near ? v : buckets.get(Math.floor(x / gridSize) + ':' + Math.floor(z / gridSize))!.vertex
  }
  const vertices: number[] = [], triangles: number[] = [], compact = new Map<number, number>()
  const add = (v: number) => {
    let n = compact.get(v)
    if (n === undefined) { n = vertices.length; compact.set(v, n); vertices.push(v) }
    return n
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = representatives[index.getX(i)], b = representatives[index.getX(i + 1)], c = representatives[index.getX(i + 2)]
    if (a !== b && b !== c && a !== c) triangles.push(add(a), add(b), add(c))
  }
  const result = new BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const data = new Float32Array(vertices.length * attribute.itemSize)
    vertices.forEach((v, i) => { for (let c = 0; c < attribute.itemSize; c++) data[i * attribute.itemSize + c] = attribute.getComponent(v, c) })
    result.setAttribute(name, new BufferAttribute(data, attribute.itemSize, attribute.normalized))
  }
  result.setIndex(triangles); result.computeBoundingBox(); result.computeBoundingSphere()
  return result
}

// 道路視点から地形の裏側に隠れる樹木区画を保守的に判定する。
export const createRoadOcclusion = (terrain: BufferGeometry, points: readonly RoadPoint[], grid: {
  minX: number; minZ: number; stepX: number; stepZ: number; cellsX: number; cellsZ: number
}) => {
  const p = terrain.getAttribute('position'), route: RouteSegmentIndexNode = createRouteSegmentIndex(points)
  const height = (x: number, z: number) => {
    const fx = (x - grid.minX) / grid.stepX, fz = (z - grid.minZ) / grid.stepZ
    if (fx < 0 || fz < 0 || fx >= grid.cellsX || fz >= grid.cellsZ) return -Infinity
    const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, a = iz * (grid.cellsX + 1) + ix
    const b = a + 1, c = a + grid.cellsX + 1, d = c + 1
    return u + v <= 1 ? p.getY(a) * (1 - u - v) + p.getY(b) * u + p.getY(c) * v
      : p.getY(d) * (u + v - 1) + p.getY(b) * (1 - v) + p.getY(c) * (1 - u)
  }
  return (camera: Vector3, bounds: { min: Vector3; max: Vector3 }) => {
    const projection = getNearestRouteProjection(camera.x, camera.z, points, route)
    if (projection.nearestDistance > 12 || camera.y - height(camera.x, camera.z) > 4) return false
    const min = bounds.min, max = bounds.max, cx = (min.x + max.x) / 2, cz = (min.z + max.z) / 2
    const targets = [[min.x, min.z], [min.x, max.z], [max.x, min.z], [max.x, max.z], [cx, cz]]
    for (const [x, z] of targets) {
      const dx = x - camera.x, dz = z - camera.z, distance = Math.hypot(dx, dz)
      if (distance < 60) return false
      let blocked = 0
      for (let d = 12; d < distance - 24; d += 12) {
        const t = d / distance, y = camera.y + (max.y - camera.y) * t
        // 格子補間と斜面の誤差を見込み、連続する地点で遮られる場合だけ除外する。
        if (height(camera.x + dx * t, camera.z + dz * t) > y + 5) {
          if (++blocked >= 3) break
        } else blocked = 0
      }
      if (blocked < 3) return false
    }
    return true
  }
}

const textureKeys = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'aoMap',
  'emissiveMap', 'displacementMap', 'lightMap', 'specularMap'] as const

// モバイル専用。描画前に世界所有のテクスチャを縮小し、補助マップと影を省く。
export const prepareMobileGraphics = (root: Object3D) => {
  const geometries = new Map<BufferGeometry, BufferGeometry>(), textures = new Set<Texture>(), materials = new Set<Material>()
  let instanceBytes = 0
  root.traverse(object => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    const instanced = mesh as Mesh & { isInstancedMesh?: boolean; instanceMatrix?: BufferAttribute; instanceColor?: BufferAttribute | null }
    if (instanced.isInstancedMesh) instanceBytes += (instanced.instanceMatrix?.array.byteLength ?? 0) + (instanced.instanceColor?.array.byteLength ?? 0)
    mesh.castShadow = false; mesh.receiveShadow = false
    let compact = geometries.get(mesh.geometry)
    if (!compact) { compact = compactGeometry(mesh.geometry); geometries.set(mesh.geometry, compact) }
    mesh.geometry = compact
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material)
  })
  for (const material of materials) {
    const m = material as Material & Record<string, unknown>
    for (const key of textureKeys) {
      const texture = m[key] as Texture | null | undefined
      if (!texture?.isTexture) continue
      if (key !== 'map' && key !== 'alphaMap') { m[key] = null; material.needsUpdate = true; continue }
      textures.add(texture)
    }
  }
  let textureBytes = 0, geometryBytes = 0
  for (const texture of textures) {
    const image = texture.image as { width: number; height: number; data?: Uint8Array }
    if (!image?.width || !image.height || (texture as Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) continue
    const scale = Math.min(1, MOBILE_TEXTURE_MAX_SIZE / Math.max(image.width, image.height))
    const w = Math.max(1, Math.floor(image.width * scale)), h = Math.max(1, Math.floor(image.height * scale))
    if (scale < 1) {
      if ((texture as Texture & { isDataTexture?: boolean }).isDataTexture && image.data instanceof Uint8Array
        && image.data.length === image.width * image.height * 4) {
        const data = new Uint8Array(w * h * 4)
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const sum = [0, 0, 0, 0], x0 = Math.floor(x * image.width / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * image.width / w))
          const y0 = Math.floor(y * image.height / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * image.height / h))
          for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++)
            for (let c = 0; c < 4; c++) sum[c] += image.data[(sy * image.width + sx) * 4 + c]
          for (let c = 0; c < 4; c++) data[(y * w + x) * 4 + c] = Math.round(sum[c] / ((x1 - x0) * (y1 - y0)))
        }
        texture.image = { data, width: w, height: h }
      } else if (typeof document !== 'undefined' && !image.data) {
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')
        if (ctx) { ctx.drawImage(image as CanvasImageSource, 0, 0, w, h); texture.image = canvas }
      }
      texture.needsUpdate = true
    }
    textureBytes += w * h * 4 * (texture.generateMipmaps ? 4 / 3 : 1)
  }
  const attributes = new Set<unknown>()
  for (const geometry of new Set(geometries.values())) {
    for (const attr of [...Object.values(geometry.attributes), geometry.index]) {
      if (attr && !attributes.has(attr)) { attributes.add(attr); geometryBytes += attr.array.byteLength }
    }
  }
  const estimate = { geometryBytes, instanceBytes, textureBytes: Math.ceil(textureBytes), totalBytes: Math.ceil(textureBytes + geometryBytes + instanceBytes) }
  mobileGraphicsEstimate = estimate
  return {
    estimatedStaticBytes: estimate.totalBytes,
    dispose: () => {
      if (mobileGraphicsEstimate === estimate) mobileGraphicsEstimate = undefined
      for (const [old, compact] of geometries) if (old !== compact) compact.dispose()
    },
  }
}
