import { Box3, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MeshBasicMaterial, Vector3, type Frustum } from 'three'
import { IZU_GRID as grid, IZU_HEIGHTS as heights } from './izuElevationData'
import { SHIZUOKA_ROAD_ELEVATION_DATUM } from './shizuokaRoadProfile'

const MISSING = -32768
const SEA = -32767
const EARTH_RADIUS = 6371000
const HEIGHT_DATUM = SHIZUOKA_ROAD_ELEVATION_DATUM.originMeters
const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

// 地球の曲率を含む見かけの高さを保ち、遠景を描画範囲内に投影する。
export const getIzuProjection = (x: number, y: number, z: number, camera: Pick<Vector3, 'x' | 'y' | 'z'>, maxDistance = Infinity) => {
  const dx = x - camera.x, dz = z - camera.z, distance = Math.max(1, Math.hypot(dx, dz))
  const radius = 2800 + Math.max(0, Math.min(1, (distance - 20000) / 60000)) * 700
  const scale = radius / distance, curvature = 0.85 * distance * distance / (2 * EARTH_RADIUS)
  const ox = dx * scale, oy = (y - camera.y - curvature) * scale, oz = dz * scale
  const limit = Math.min(1, maxDistance / Math.max(0.001, Math.hypot(ox, oy, oz)))
  return [camera.x + ox * limit, camera.y + oy * limit, camera.z + oz * limit] as const
}

// ワールドの縮尺とカメラの遠クリップ距離に合わせ、方位と仰角を保って投影する。
export const getIzuMaxDistance = (far: number, worldScale: number) =>
  Number.isFinite(far) && far > 0 && Number.isFinite(worldScale) && worldScale > 0
    ? Math.min(100000, far * 0.98 / worldScale) : 3920

// 有効な標高に接する海岸だけを海面へつなぐ。格子外は地平線下へ下げる。
export const createIzuGeometry = () => {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const rock = new Color('#465f4b'), low = new Color('#68755d'), haze = new Color('#b7c9d3')
  const heightAt = (x: number, z: number) => {
    if (x < 0 || z < 0 || x >= grid.width || z >= grid.height) return null
    const value = heights[z * grid.width + x]
    return value === MISSING ? null : value === SEA ? 0 : Math.max(0, value / 2)
  }
  const isLand = (index: number) => heights[index] !== MISSING && heights[index] !== SEA
  for (let z = 0; z < grid.height; z++) for (let x = 0; x < grid.width; x++) {
    const h = heightAt(x, z) ?? 0
    const edge = Math.min(x, z, grid.width - 1 - x, grid.height - 1 - z) * grid.step
    const fade = 1 - smooth(edge / 6000)
    positions.push(grid.minX + x * grid.step, (h - HEIGHT_DATUM) * (1 - fade) - 1200 * fade,
      grid.minZ + z * grid.step)
    const dx = ((heightAt(x + 1, z) ?? h) - (heightAt(x - 1, z) ?? h)) / (2 * grid.step)
    const dz = ((heightAt(x, z + 1) ?? h) - (heightAt(x, z - 1) ?? h)) / (2 * grid.step)
    const light = Math.max(0, (-dx * 30 + 45 - dz * 20) / (Math.hypot(dx, 1, dz) * Math.hypot(30, 45, 20)))
    const color = low.clone().lerp(rock, smooth(h / 1200)).multiplyScalar(0.48 + light * 0.95)
      .lerp(haze, 0.46)
    colors.push(color.r, color.g, color.b)
  }
  for (let z = 0; z < grid.height - 1; z++) for (let x = 0; x < grid.width - 1; x++) {
    const a = z * grid.width + x, b = a + 1, c = a + grid.width, d = c + 1
    if ((isLand(a) || isLand(b) || isLand(c)) && [a, b, c].every(i => heights[i] !== MISSING))
      indices.push(a, c, b)
    if ((isLand(b) || isLand(c) || isLand(d)) && [b, c, d].every(i => heights[i] !== MISSING))
      indices.push(b, c, d)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  // 区画間で共有する頂点をモバイル向けの個別再圧縮で複製しない。
  geometry.userData.preserveMobileGeometry = true
  return geometry
}

// 頂点を共有し、元の三角形をそのまま地理格子の区画へ振り分ける。
export const createIzuChunks = (source: BufferGeometry, chunkSize = 40) => {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) throw new Error('伊豆遠景の区画サイズが不正です')
  const positions = source.getAttribute('position'), index = source.getIndex()!
  const columns = Math.ceil((grid.width - 1) / chunkSize)
  const entries = new Map<number, { indices: number[]; bounds: Box3 }>()
  const point = new Vector3()
  for (let i = 0; i < index.count; i += 3) {
    const triangle = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const x = Math.min(...triangle.map(v => v % grid.width))
    const z = Math.min(...triangle.map(v => Math.floor(v / grid.width)))
    const key = Math.floor(z / chunkSize) * columns + Math.floor(x / chunkSize)
    let entry = entries.get(key)
    if (!entry) { entry = { indices: [], bounds: new Box3() }; entries.set(key, entry) }
    entry.indices.push(...triangle)
    for (const vertex of triangle) entry.bounds.expandByPoint(point.fromBufferAttribute(positions, vertex))
  }
  return [...entries].map(([key, entry]) => {
    const geometry = new BufferGeometry()
    for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
    geometry.setIndex(entry.indices)
    geometry.userData.preserveMobileGeometry = true
    return { key, geometry, bounds: entry.bounds }
  })
}

// 投影後の側面視錐台に入る可能性を、元座標の箱と曲率の範囲から保守的に判定する。
// 投影倍率は正なので、カメラを通る4平面では倍率を掛ける前の符号で判定できる。
export const isIzuChunkVisible = (bounds: Box3, camera: Vector3, frustum: Frustum) => {
  const { min, max } = bounds
  const nearX = Math.max(min.x - camera.x, 0, camera.x - max.x)
  const nearZ = Math.max(min.z - camera.z, 0, camera.z - max.z)
  const farX = Math.max(Math.abs(min.x - camera.x), Math.abs(max.x - camera.x))
  const farZ = Math.max(Math.abs(min.z - camera.z), Math.abs(max.z - camera.z))
  const curvatureMin = 0.85 * (nearX * nearX + nearZ * nearZ) / 12742000
  const curvatureMax = 0.85 * (farX * farX + farZ * farZ) / 12742000
  for (let i = 0; i < 4; i++) {
    const n = frustum.planes[i].normal
    const upper = n.x * ((n.x >= 0 ? max.x : min.x) - camera.x)
      + n.y * ((n.y >= 0 ? max.y : min.y) - camera.y)
      + n.z * ((n.z >= 0 ? max.z : min.z) - camera.z)
      - n.y * (n.y >= 0 ? curvatureMin : curvatureMax)
    if (upper < -1) return false
  }
  return true
}

export const createIzuMaterial = (camera: Vector3, maxDistance = { value: 3920 }) => {
  const material = new MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false })
  material.onBeforeCompile = shader => {
    shader.uniforms.uIzuCamera = { value: camera }
    shader.uniforms.uIzuMaxDistance = maxDistance
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uIzuCamera;\nuniform float uIzuMaxDistance;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 delta = position.xz - uIzuCamera.xz;
        float distanceToLand = max(length(delta), 1.0);
        float radius = 2800.0 + clamp((distanceToLand - 20000.0) / 60000.0, 0.0, 1.0) * 700.0;
        float projectionScale = radius / distanceToLand;
        float curvature = 0.85 * distanceToLand * distanceToLand / 12742000.0;
        vec3 offset = vec3(delta.x, position.y - uIzuCamera.y - curvature, delta.y) * projectionScale;
        offset *= min(1.0, uIzuMaxDistance / max(length(offset), 0.001));
        transformed = uIzuCamera + offset;`)
  }
  material.customProgramCacheKey = () => 'izu-distance-projection'
  return material
}

// 海面の遠方部分を曲率に沿って投影し、半島の海岸線につなぐ。
export const createIzuSeaHorizon = (camera: Vector3, maxDistance = { value: 3920 }) => {
  const positions: number[] = [], indices: number[] = []
  const segments = 96, rings = 16
  for (let ring = 0; ring <= rings; ring++) for (let i = 0; i <= segments; i++) {
    const angle = (30 + i / segments * 170) * Math.PI / 180
    positions.push(Math.sin(angle), ring / rings, -Math.cos(angle))
    if (ring > 0 && i > 0) {
      const d = ring * (segments + 1) + i, c = d - 1, b = d - segments - 1, a = b - 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  const material = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false, toneMapped: false })
  material.forceSinglePass = true
  material.onBeforeCompile = shader => {
    shader.uniforms.uIzuCamera = { value: camera }
    shader.uniforms.uIzuMaxDistance = maxDistance
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uIzuCamera;\nuniform float uIzuMaxDistance;\nvarying float vSeaBand;\nvarying float vSeaAngle;\nvarying float vSeaElevation;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float heightAboveSea = max(1.0, uIzuCamera.y + 73.87);
        float horizon = max(4000.0, sqrt(2.0 * 6371000.0 * heightAboveSea / 0.85));
        float distanceToSea = mix(4000.0, horizon, position.y);
        float drop = 0.85 * distanceToSea * distanceToSea / 12742000.0;
        float slope = (-73.87 - uIzuCamera.y - drop) / distanceToSea;
        vec3 offset = vec3(position.x, slope, position.z) * 3750.0;
        offset *= min(1.0, uIzuMaxDistance / max(length(offset), 0.001));
        transformed = uIzuCamera + offset;
        vSeaBand = position.y;
        float angle = atan(position.x, -position.z);
        vSeaAngle = angle < 0.0 ? angle + 6.2831853 : angle;
        vSeaElevation = slope / sqrt(1.0 + slope * slope);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSeaBand;\nvarying float vSeaAngle;\nvarying float vSeaElevation;')
      .replace('#include <opaque_fragment>', `
        vec3 skySrgb = mix(vec3(113.0, 131.0, 138.0), vec3(216.0, 228.0, 233.0),
          smoothstep(-0.32, 0.0, vSeaElevation) ) / 255.0;
        vec3 skyLinear = pow((skySrgb + 0.055) / 1.055, vec3(2.4));
        vec3 waterLinear = vec3(0.078, 0.238, 0.356);
        float haze = 0.82 + 0.18 * smoothstep(0.0, 1.0, vSeaBand);
        outgoingLight = mix(waterLinear, skyLinear, haze);
        diffuseColor.a *= smoothstep(0.0, 0.06, vSeaBand) * (1.0 - smoothstep(0.97, 1.0, vSeaBand))
          * smoothstep(0.524, 0.873, vSeaAngle) * (1.0 - smoothstep(3.054, 3.316, vSeaAngle));
        #include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => 'izu-sea-horizon'
  return { geometry, material }
}
