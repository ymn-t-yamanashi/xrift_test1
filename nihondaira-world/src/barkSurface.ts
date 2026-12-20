import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three'

export const BARK_TEXTURE_WIDTH = 256
export const BARK_TEXTURE_HEIGHT = 512
export const BARK_TEXTURE_HEIGHT_METERS = 1.8
const wrap = (n: number, period: number) => ((n % period) + period) % period
const smooth = (a: number, b: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const hash = (x: number, y: number, seed: number) => {
  let n = Math.imul(x + seed, 0x45d9f3b) ^ Math.imul(y + 31, 0x27d4eb2d)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}
const field = (u: number, v: number, nx: number, ny: number, seed: number) => {
  const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y)
  const fx = smooth(0, 1, x - ix), fy = smooth(0, 1, y - iy)
  const at = (a: number, b: number) => hash(wrap(ix + a, nx), wrap(iy + b, ny), seed)
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy)
    + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
}

// 幹に沿う裂け目、細かな繊維、疎らな地衣類を周期的に生成する。
export const getBarkSurfaceColor = (u: number, v: number): [number, number, number] => {
  const warp = (field(u, v, 8, 5, 31) - 0.5) * 0.027 + (field(u, v, 19, 9, 71) - 0.5) * 0.009
  const ridge = field(u + warp, v, 39, 5, 113) * 0.68 + field(u + warp * 0.7, v, 83, 14, 179) * 0.32
  const crack = smooth(0.57, 0.79, ridge)
  const fibre = (field(u + warp * 0.5, v, 151, 37, 223) - 0.5) * 15
  const grain = (field(u, v, 237, 239, 307) - 0.5) * 11
  const plate = (field(u, v, 13, 11, 401) - 0.5) * 14
  const lichen = smooth(0.70, 0.86, field(u, v, 17, 19, 503))
    * smooth(0.35, 0.75, field(u, v, 63, 57, 557))
  const light = fibre + grain + plate - crack * 31
  return [105 + light + lichen * 18, 87 + light * 0.85 + lichen * 29, 68 + light * 0.72 + lichen * 21]
}

export const createBarkSurfacePixels = () => {
  const width = BARK_TEXTURE_WIDTH, height = BARK_TEXTURE_HEIGHT, pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const color = getBarkSurfaceColor((x + 0.5) / width, (y + 0.5) / height)
    const i = (y * width + x) * 4
    pixels.set([...color.map(c => Math.max(0, Math.min(255, Math.round(c)))), 255], i)
  }
  return pixels
}

export const createBarkTexture = () => {
  const texture = new DataTexture(createBarkSurfacePixels(), BARK_TEXTURE_WIDTH, BARK_TEXTURE_HEIGHT, RGBAFormat)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}
