export const RETAINING_WALL_TEXTURE_METERS = 6
export const RETAINING_WALL_TEXTURE_WIDTH = 512
export const RETAINING_WALL_TEXTURE_HEIGHT = 128

const hash = (x: number, y: number, seed: number) => {
  let n = Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d) ^ seed
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}
const smooth = (t: number) => t * t * (3 - 2 * t)
const field = (u: number, v: number, nx: number, ny: number, seed: number) => {
  const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y)
  const a = smooth(x - ix), b = smooth(y - iy)
  const at = (dx: number, dy: number) => hash(((ix + dx) % nx + nx) % nx, iy + dy, seed)
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b)
    + (at(0, 1) * (1 - a) + at(1, 1) * a) * b
}
const clamp = (n: number) => Math.max(0, Math.min(1, n))

// 壁面全体に続く湿り、苔、骨材の色を生成する。横方向は周期境界でつながる。
export const getRetainingWallSurfaceColor = (u: number, v: number): [number, number, number] => {
  const damp = field(u, v, 13, 3, 71)
  const streak = field(u, v, 57, 2, 193)
  const cluster = field(u, v, 23, 8, 317)
  const fine = field(u, v, 151, 39, 503)
  const grain = hash(Math.floor(((u % 1 + 1) % 1) * RETAINING_WALL_TEXTURE_WIDTH), Math.floor(v * RETAINING_WALL_TEXTURE_HEIGHT), 811)
  // 下端に水分を残し、苔は局所的な斑点に限定する。
  const baseDamp = (1 - clamp(v * 1.7)) * (0.45 + damp * 0.55)
  const moss = clamp((cluster * 0.54 + damp * 0.26 + fine * 0.20 + baseDamp * 0.34 - 0.67) * 7)
  const shade = (fine - 0.5) * 19 + (grain - 0.5) * 15 - baseDamp * 19
    - clamp((streak - 0.60) * 2.5) * (5 + 10 * damp)
  return [150 + shade - moss * 44, 148 + shade - moss * 34, 142 + shade - moss * 58]
}

export const createRetainingWallSurfacePixels = () => {
  const pixels = new Uint8ClampedArray(RETAINING_WALL_TEXTURE_WIDTH * RETAINING_WALL_TEXTURE_HEIGHT * 4)
  for (let y = 0; y < RETAINING_WALL_TEXTURE_HEIGHT; y++) for (let x = 0; x < RETAINING_WALL_TEXTURE_WIDTH; x++) {
    // Canvasの上端を壁の上端に対応させる。
    const color = getRetainingWallSurfaceColor((x + 0.5) / RETAINING_WALL_TEXTURE_WIDTH,
      1 - (y + 0.5) / RETAINING_WALL_TEXTURE_HEIGHT)
    const i = (y * RETAINING_WALL_TEXTURE_WIDTH + x) * 4
    pixels.set([...color, 255], i)
  }
  return pixels
}
