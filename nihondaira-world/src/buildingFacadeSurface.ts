import { DataTexture, RepeatWrapping, RGBAFormat, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter } from 'three'

export const BUILDING_FACADE_SURFACE_PERIOD_METERS = 4
export const BUILDING_FACADE_SURFACE_SIZE = 256

const mod = (x: number, n: number) => ((x % n) + n) % n
const smooth = (t: number) => t * t * (3 - 2 * t)
const smoothstep = (a: number, b: number, x: number) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a))))

const hash = (x: number, y: number) => {
  let n = Math.imul(x + 47, 374761393) ^ Math.imul(y + 19, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

// 格子を両軸で折り返し、雨筋も粒子も継ぎ目で連続させる。
const noise = (u: number, v: number, nx: number, ny: number) => {
  const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y)
  const tx = smooth(x - ix), ty = smooth(y - iy)
  const at = (a: number, b: number) => hash(mod(a, nx), mod(b, ny))
  const top = at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx
  const bottom = at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx
  return top * (1 - ty) + bottom * ty
}

// u, v は4mを1とする UV。v を壁の上方向に合わせると雨筋が縦になる。
// 戻り値は丸める前の中立グレースケールの sRGB 画素値。
export const sampleBuildingFacadeSurface = (u: number, v: number) => {
  const period = BUILDING_FACADE_SURFACE_PERIOD_METERS
  const warpedV = v + (noise(u, v, 12, 8) - 0.5) * 0.008 / period
  const rowPosition = warpedV * 4
  const row = Math.floor(rowPosition), rowFraction = rowPosition - row
  const horizontalDistance = Math.min(rowFraction, 1 - rowFraction) * period / 4
  const panelPosition = u * 2 + mod(row, 2) * 0.5 + (noise(u, v, 8, 12) - 0.5) * 0.008 / 2
  const panelFraction = panelPosition - Math.floor(panelPosition)
  const verticalDistance = Math.min(panelFraction, 1 - panelFraction) * period / 2
  const horizontalJoint = 1 - smoothstep(0.004, 0.028, horizontalDistance)
  // 横目地の位置で縦目地の段を切り替える。
  const verticalJoint = (1 - smoothstep(0.004, 0.028, verticalDistance))
    * smoothstep(0.008, 0.055, horizontalDistance)
  const cloud = noise(u, v, 5, 5)
  const rain = noise(u, v, 40, 4) * 0.7 + noise(u, v, 75, 7) * 0.3
  const grain = (noise(u, v, 128, 128) - 0.5) * 10 + (noise(u, v, 256, 256) - 0.5) * 5
  return 244 + (cloud - 0.5) * 10 + grain
    - Math.max(0, rain - 0.48) * (13 + cloud * 10)
    - horizontalJoint * 12 - verticalJoint * 9
}

export const createBuildingFacadeSurfacePixels = () => {
  const size = BUILDING_FACADE_SURFACE_SIZE, pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const value = Math.round(sampleBuildingFacadeSurface((x + 0.5) / size, (y + 0.5) / size))
    const i = (y * size + x) * 4
    pixels.set([value, value, value, 255], i)
  }
  return pixels
}

export const createBuildingFacadeSurfaceTexture = () => {
  const texture = new DataTexture(createBuildingFacadeSurfacePixels(), BUILDING_FACADE_SURFACE_SIZE, BUILDING_FACADE_SURFACE_SIZE, RGBAFormat)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}
