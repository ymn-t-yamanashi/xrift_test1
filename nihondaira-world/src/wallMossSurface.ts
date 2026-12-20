import { DataTexture, LinearFilter, LinearMipMapLinearFilter, RGBAFormat } from 'three'

const size = 128
// 回転した苔の模様が壁の上下端からはみ出さないようにする。
export const fitWallMossPatch = (wallHeight: number, width: number, height: number, roll: number, fraction: number) => {
  const extent = 1.16 * Math.hypot(width * Math.sin(roll), height * Math.cos(roll))
  const scale = Math.min(1, Math.max(0, wallHeight / 2 - 0.01) / extent)
  const margin = extent * scale + 0.01
  return { width: width * scale, height: height * scale, center: margin + fraction * (wallHeight - 2 * margin) }
}
const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + 19.3) * 43758.5453
  return n - Math.floor(n)
}
const noise = (x: number, y: number) => {
  const ix = Math.floor(x), iy = Math.floor(y)
  const u = x - ix, v = y - iy
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
  const top = hash(ix, iy) * (1 - a) + hash(ix + 1, iy) * a
  const bottom = hash(ix, iy + 1) * (1 - a) + hash(ix + 1, iy + 1) * a
  return top * (1 - b) + bottom * b
}

// 苔の縁と細かな空隙を共有テクスチャで表現する。
export const createWallMossPixels = () => {
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size
    const radius = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2)
    const coarse = noise(u * 7, v * 7), fine = noise(u * 36, v * 36)
    const grain = hash(x, y)
    const coverage = (1 - radius) * 0.8 + coarse * 0.47 + fine * 0.23 - 0.46
    const alpha = Math.max(0, Math.min(1, coverage * 9)) * (0.65 + grain * 0.35)
    const tone = Math.round(145 + 57 * fine + 43 * grain)
    const i = (y * size + x) * 4
    pixels.set([tone, tone, tone, Math.round(alpha * 255)], i)
  }
  return pixels
}

export const createWallMossTexture = () => {
  const texture = new DataTexture(createWallMossPixels(), size, size, RGBAFormat)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipMapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
