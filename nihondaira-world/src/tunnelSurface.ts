// 覆工の打継ぎ、骨材、薄い水染みを周期的な素材として生成する。
export const TUNNEL_LINING_LENGTH_METERS = 8
export const TUNNEL_LINING_PERIMETER_METERS = 16
export const TUNNEL_LIGHT_SPACING_METERS = 9

const hash = (x: number, y: number, seed: number) => {
  let n = Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d) ^ seed
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}
const smooth = (t: number) => t * t * (3 - 2 * t)
const wrap = (x: number, n: number) => ((x % n) + n) % n
const field = (u: number, v: number, nx: number, ny: number, seed: number) => {
  const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y)
  const fx = smooth(x - ix), fy = smooth(y - iy)
  const at = (dx: number, dy: number) => hash(wrap(ix + dx, nx), wrap(iy + dy, ny), seed)
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy)
    + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
}

export const getTunnelLiningTone = (u: number, v: number) => {
  const jointDistance = Math.min(wrap(u, 1), 1 - wrap(u, 1)) * TUNNEL_LINING_LENGTH_METERS
  const formPosition = wrap(v * 8, 1)
  const formDistance = Math.min(formPosition, 1 - formPosition) * 2
  const joint = Math.max(0, 1 - jointDistance / 0.045)
  const form = Math.max(0, 1 - formDistance / 0.025)
  const patch = (field(u, v, 7, 11, 42) - 0.5) * 13 + (field(u, v, 28, 37, 81) - 0.5) * 5
  const stain = Math.max(0, field(u, v, 34, 5, 143) - 0.62) * 17
  return patch - stain - joint * 28 - form * 8
}

export const createTunnelLiningPixels = () => {
  const width = 512, height = 256, pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const tone = getTunnelLiningTone((x + 0.5) / width, (y + 0.5) / height) + (hash(x, y, 91) - 0.5) * 11
    const i = (y * width + x) * 4
    pixels[i] = 154 + tone
    pixels[i + 1] = 153 + tone
    pixels[i + 2] = 148 + tone
    pixels[i + 3] = 255
  }
  return pixels
}

export const getTunnelLightStations = (from: number, to: number) => {
  const count = Math.max(1, Math.floor((to - from) / TUNNEL_LIGHT_SPACING_METERS))
  const spacing = (to - from) / count
  return Array.from({ length: count }, (_, i) => ({
    distance: from + (i + 0.5) * spacing,
    lateral: (i % 2 ? -1 : 1) * 3.25,
    height: 4.85,
  }))
}
