// 12m周期の路面塗装。色と欠けは手続き生成し、画像素材は使わない。
export const ROAD_PAINT_WIDTH = 64
export const ROAD_PAINT_HEIGHT = 1024
export const ROAD_PAINT_PERIOD_METERS = 12

const hash = (x: number, y: number, salt: number) => {
  let n = Math.imul(x + salt, 374761393) ^ Math.imul(y - salt, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}
const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}
const noise = (u: number, v: number, across: number, along: number, salt: number) => {
  const x = u * across, y = v * along
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = smooth(x - ix), fy = smooth(y - iy)
  const a = hash(ix, iy % along, salt), b = hash(ix + 1, iy % along, salt)
  const c = hash(ix, (iy + 1) % along, salt), d = hash(ix + 1, (iy + 1) % along, salt)
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
}

export const createRoadPaintPixels = (base: readonly [number, number, number]) => {
  const pixels = new Uint8ClampedArray(ROAD_PAINT_WIDTH * ROAD_PAINT_HEIGHT * 4)
  for (let y = 0; y < ROAD_PAINT_HEIGHT; y += 1) {
    for (let x = 0; x < ROAD_PAINT_WIDTH; x += 1) {
      const u = (x + 0.5) / ROAD_PAINT_WIDTH, v = y / ROAD_PAINT_HEIGHT
      const grain = hash(x, y, 713)
      const broad = noise(u, v, 3, 72, 19)
      const chips = noise(u, v, 11, 440, 87)
      const edge = smooth((Math.abs(u - 0.5) - 0.33) / 0.17)
      const damage = smooth((broad * 0.50 + chips * 0.32 + grain * 0.18 - (0.67 - edge * 0.12)) / 0.18)
      const brightness = 0.93 + grain * 0.09
      const asphalt = 96 + grain * 25
      const index = (y * ROAD_PAINT_WIDTH + x) * 4
      for (let channel = 0; channel < 3; channel += 1) {
        const paint = base[channel] * brightness
        pixels[index + channel] = paint * (1 - damage) + (asphalt - channel * 2) * damage
      }
      pixels[index + 3] = 255
    }
  }
  return pixels
}
