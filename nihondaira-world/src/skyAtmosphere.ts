import { SUN_OFFSET } from './sunShadow'

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const hash = (x: number, z: number) => {
  let n = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const noise = (x: number, z: number) => {
  const ix = Math.floor(x), iz = Math.floor(z)
  const u = smooth(0, 1, x - ix), v = smooth(0, 1, z - iz)
  return mix(mix(hash(ix, iz), hash(ix + 1, iz), u),
    mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v)
}
const fractal = (x: number, z: number, octaves = 4) => {
  let value = 0, amplitude = 0.54
  for (let i = 0; i < octaves; i++) {
    value += noise(x, z) * amplitude
    const nextX = x * 1.72 - z * 1.03 + 17.3
    z = x * 1.03 + z * 1.72 - 9.2
    x = nextX
    amplitude *= 0.46
  }
  return value
}
const sunLength = Math.hypot(...SUN_OFFSET)
export const SKY_SUN_DIRECTION = [SUN_OFFSET[0] / sunLength, SUN_OFFSET[1] / sunLength, SUN_OFFSET[2] / sunLength] as const

// 方向から空の色を求める。雲は遠方の水平面へ投影して地平線で薄くする。
export const sampleSkyAtmosphere = (x: number, y: number, z: number) => {
  const length = Math.hypot(x, y, z) || 1
  x /= length; y /= length; z /= length
  const elevation = Math.max(0, y)
  const gradient = smooth(0, 0.92, elevation)
  const lower = smooth(-0.32, 0, y)
  let r = y >= 0 ? mix(216, 118, gradient) : mix(113, 216, lower)
  let g = y >= 0 ? mix(228, 169, gradient) : mix(131, 228, lower)
  let b = y >= 0 ? mix(233, 215, gradient) : mix(138, 233, lower)
  const sunDot = Math.max(-1, Math.min(1, x * SKY_SUN_DIRECTION[0] + y * SKY_SUN_DIRECTION[1] + z * SKY_SUN_DIRECTION[2]))
  const glow = Math.exp(-Math.sqrt(Math.max(0, 2 * (1 - sunDot))) * 5) * 0.34 * smooth(-0.05, 0.08, y)
  r = mix(r, 255, glow); g = mix(g, 240, glow); b = mix(b, 213, glow)
  let cloud = 0
  if (y > 0.08) {
    const px = x / y, pz = z / y
    const warp = noise(px * 0.6 + 21, pz * 0.6 - 12) - 0.5
    const cx = px * 0.82 + warp * 0.6 + 4.7, cz = pz * 0.82 + warp * 0.6 - 8.1
    const billow = fractal(cx, cz, 6)
    const wisps = fractal(px * 0.48 - pz * 0.19 - 14, pz * 1.7 + px * 0.23 + 7)
    cloud = Math.max(smooth(0.53, 0.71, billow) * 0.83, smooth(0.61, 0.79, wisps) * 0.36)
      * smooth(0.08, 0.26, y)
    const rim = noise(cx, cz) - noise(cx + SKY_SUN_DIRECTION[0] * 0.3, cz + SKY_SUN_DIRECTION[2] * 0.3)
    const light = 216 + 30 * smooth(0.5, 0.76, billow) + rim * 24 + 8 * glow
    r = mix(r, light, cloud); g = mix(g, light + 2, cloud); b = mix(b, light + 3, cloud)
  }
  const channel = (value: number) => Math.max(0, Math.min(255, value))
  return { r: channel(r), g: channel(g), b: channel(b), cloud }
}

// Three.js の球面 UV に合わせ、左右の継ぎ目が同じ方向になるよう生成する。
export const getSkyDirection = (u: number, v: number) => {
  const phi = u * Math.PI * 2, theta = (1 - v) * Math.PI
  return [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)] as const
}

export const createSkyPixels = (width = 1024, height = 512) => {
  const pixels = new Uint8Array(width * height * 4)
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const direction = getSkyDirection((col + 0.5) / width, (row + 0.5) / height)
    const { r, g, b } = sampleSkyAtmosphere(...direction)
    const i = (row * width + col) * 4
    pixels[i] = Math.round(r); pixels[i + 1] = Math.round(g); pixels[i + 2] = Math.round(b); pixels[i + 3] = 255
  }
  return pixels
}
