import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

const hash = (x: number, y: number, seed: number) => {
  let n = Math.imul(x + seed, 374761393) ^ Math.imul(y - seed, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}
const noise = (x: number, y: number, scale: number, seed: number) => {
  const u = x / scale, v = y / scale, a = Math.floor(u), b = Math.floor(v)
  const dx = smooth(u - a), dy = smooth(v - b)
  const top = hash(a, b, seed) * (1 - dx) + hash(a + 1, b, seed) * dx
  const bottom = hash(a, b + 1, seed) * (1 - dx) + hash(a + 1, b + 1, seed) * dx
  return top * (1 - dy) + bottom * dy
}

// 数字の輪郭付近を中心に塗装を小さく欠かす。元の文字形は維持する。
export function* applyPavementNumberWearSteps(pixels: Uint8ClampedArray, width: number, height: number,
  seed: number): Generator<void, void, undefined> {
  const original = pixels.slice()
  const alpha = (x: number, y: number) => x < 0 || y < 0 || x >= width || y >= height
    ? 0 : original[(y * width + x) * 4 + 3]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (!original[i + 3]) continue
      const edge = Math.min(alpha(x - 3, y), alpha(x + 3, y), alpha(x, y - 3), alpha(x, y + 3)) < 128
      const field = noise(x, y, 11, seed) * 0.50 + noise(x, y, 3, seed + 41) * 0.32 + hash(x, y, seed + 83) * 0.18
      const wear = smooth((field - (edge ? 0.56 : 0.73)) / 0.20)
      pixels[i + 3] = Math.round(original[i + 3] * (1 - wear * 0.92))
    }
    yield
  }
}
export const applyPavementNumberWear = (pixels: Uint8ClampedArray, width: number, height: number, seed: number) =>
  finishIncrementalBuild(applyPavementNumberWearSteps(pixels, width, height, seed))

export const applyPavementNumberWearInSlices = (pixels: Uint8ClampedArray, width: number, height: number, seed: number,
  options: { maxSliceMs?: number; signal?: AbortSignal } = {}) =>
  runIncrementalBuild(applyPavementNumberWearSteps(pixels, width, height, seed), options)
