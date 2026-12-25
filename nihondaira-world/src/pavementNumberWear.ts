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

type HorizontalNoiseTable = { values: Float64Array; width: number; scale: number }

function* createHorizontalNoiseTableSteps(width: number, height: number, scale: number,
  seed: number): Generator<void, HorizontalNoiseTable, undefined> {
  const columns = new Int32Array(width)
  const xWeights = new Float64Array(width)
  for (let x = 0; x < width; x++) {
    const u = x / scale, a = Math.floor(u)
    columns[x] = a
    xWeights[x] = smooth(u - a)
    if ((x + 1) % 128 === 0) yield
  }

  const rowCount = Math.floor((height - 1) / scale) + 2
  const values = new Float64Array(rowCount * width)
  for (let row = 0; row < rowCount; row++) {
    const offset = row * width
    for (let x = 0; x < width; x++) {
      const column = columns[x], weight = xWeights[x]
      values[offset + x] = hash(column, row, seed) * (1 - weight) + hash(column + 1, row, seed) * weight
    }
    yield
  }
  return { values, width, scale }
}

// 数字の輪郭付近を中心に塗装を小さく欠かす。元の文字形は維持する。
export function* applyPavementNumberWearSteps(pixels: Uint8ClampedArray, width: number, height: number,
  seed: number): Generator<void, void, undefined> {
  const original = pixels.slice()
  const broadNoise = yield* createHorizontalNoiseTableSteps(width, height, 11, seed)
  const fineNoise = yield* createHorizontalNoiseTableSteps(width, height, 3, seed + 41)
  const alpha = (x: number, y: number) => x < 0 || y < 0 || x >= width || y >= height
    ? 0 : original[(y * width + x) * 4 + 3]
  for (let y = 0; y < height; y++) {
    const broadV = y / broadNoise.scale, broadRow = Math.floor(broadV), broadWeight = smooth(broadV - broadRow)
    const fineV = y / fineNoise.scale, fineRow = Math.floor(fineV), fineWeight = smooth(fineV - fineRow)
    const broadOffset = broadRow * width, fineOffset = fineRow * width
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (!original[i + 3]) continue
      const edge = Math.min(alpha(x - 3, y), alpha(x + 3, y), alpha(x, y - 3), alpha(x, y + 3)) < 128
      const broadTop = broadNoise.values[broadOffset + x]
      const broadBottom = broadNoise.values[broadOffset + width + x]
      const fineTop = fineNoise.values[fineOffset + x]
      const fineBottom = fineNoise.values[fineOffset + width + x]
      const broad = broadTop * (1 - broadWeight) + broadBottom * broadWeight
      const fine = fineTop * (1 - fineWeight) + fineBottom * fineWeight
      const field = broad * 0.50 + fine * 0.32 + hash(x, y, seed + 83) * 0.18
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
