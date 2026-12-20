import { DataTexture, RepeatWrapping, RGBAFormat, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter } from 'three'

export const BUILDING_SURFACE_PERIOD_METERS = 4
export const BUILDING_SURFACE_SIZE = 256

const hash = (x: number, y: number) => {
  let n = Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

// 周期境界を共有する補間ノイズで、塗り壁の粒と薄い雨筋を作る。
const noise = (u: number, v: number, nx: number, ny: number) => {
  const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const tx = smooth(x - ix), ty = smooth(y - iy)
  const at = (a: number, b: number) => hash(a % nx, b % ny)
  const top = at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx
  const bottom = at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx
  return top * (1 - ty) + bottom * ty
}

export const createBuildingSurfacePixels = () => {
  const size = BUILDING_SURFACE_SIZE, pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size
    const cloud = noise(u, v, 5, 5), grain = hash(x, y)
    const streak = noise(u, v, 40, 4)
    const value = Math.round(246 + (cloud - 0.5) * 9 + (grain - 0.5) * 7 - Math.max(0, streak - 0.55) * 16)
    const i = (y * size + x) * 4
    pixels.set([value, value, value, 255], i)
  }
  return pixels
}

export const createBuildingSurfaceTexture = () => {
  const texture = new DataTexture(createBuildingSurfacePixels(), BUILDING_SURFACE_SIZE, BUILDING_SURFACE_SIZE, RGBAFormat)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}
