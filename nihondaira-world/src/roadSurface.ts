import { ROAD_APPEARANCE } from './shizuokaRoadAppearance'

export const ROAD_SURFACE_TEXTURE_SIZE = 512

const hash = (x: number, y: number, seed: number) => {
  let value = Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d) ^ seed
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295
}
const wrap = (value: number, period: number) => ((value % period) + period) % period
const smooth = (t: number) => t * t * (3 - 2 * t)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

// 周期境界を共有する滑らかな色むら。
const field = (u: number, v: number, nx: number, ny: number, seed: number) => {
  const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y)
  const fx = smooth(x - ix), fy = smooth(y - iy)
  const at = (dx: number, dy: number) => hash(wrap(ix + dx, nx), wrap(iy + dy, ny), seed)
  return mix(mix(at(0, 0), at(1, 0), fx), mix(at(0, 1), at(1, 1), fx), fy)
}

export const getRoadSurfaceTone = (u: number, v: number) => {
  const warp = field(u, v, 5, 7, 13) - 0.5
  const broad = field(u + warp * 0.045, v + warp * 0.035, 4, 6, 71) - 0.5
  const medium = field(u + warp * 0.025, v, 13, 19, 193) - 0.5
  const fine = field(u, v, 42, 61, 317) - 0.5
  const lateral = wrap(u, 1)
  const trackStrength = 0.6 + field(0, v, 1, 5, 503) * 0.8
  let track = 0
  for (const center of [0.16, 0.36, 0.64, 0.84]) {
    const distance = Math.abs(lateral - center)
    const weight = Math.max(0, 1 - distance / 0.055)
    track += smooth(weight) * trackStrength
  }
  return broad * 10 + medium * 7 + fine * 4 - track * 1.8
}

export const createRoadSurfacePixels = () => {
  const size = ROAD_SURFACE_TEXTURE_SIZE
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const tone = getRoadSurfaceTone((x + 0.5) / size, (y + 0.5) / size)
    const grain = hash(x, y, 811) - 0.5
    const aggregate = grain * 15 + (grain > 0.43 ? 3 : grain < -0.45 ? -3 : 0)
    const i = (y * size + x) * 4
    pixels[i] = 119 + tone + aggregate
    pixels[i + 1] = 117 + tone + aggregate
    pixels[i + 2] = 114 + tone + aggregate
    pixels[i + 3] = 255
  }
  return pixels
}

// 路面全体の経年による色差。距離に沿った非周期の値を左右で滑らかにつなぐ。
// 実際の補修履歴や路面測色を表す値ではない。
const stationField = (distance: number, scale: number, seed: number) => {
  const position = distance / scale
  const cell = Math.floor(position)
  return mix(hash(cell, 0, seed), hash(cell + 1, 0, seed), smooth(position - cell))
}

// オルソの明度候補から推定した補正。左右の候補を路面内で連続させる。
export const getRoadAppearanceCorrection = (distance: number, lateral: number) => {
  if (distance <= ROAD_APPEARANCE[0][0] || distance >= ROAD_APPEARANCE[ROAD_APPEARANCE.length - 1][0]) return 0
  const index = Math.min(ROAD_APPEARANCE.length - 2, Math.floor((distance - ROAD_APPEARANCE[0][0]) / 5))
  const a = ROAD_APPEARANCE[index], b = ROAD_APPEARANCE[index + 1]
  const t = smooth((distance - a[0]) / (b[0] - a[0]))
  const left = mix(a[1], b[1], t) / 1000, right = mix(a[2], b[2], t) / 1000
  // 負の横断方向はUVの大きい側に対応する。
  return mix(right, left, smooth(Math.max(0, Math.min(1, (lateral - 0.25) * 2))))
}

export const getRoadWeatheringTint = (distance: number, lateral: number): [number, number, number] => {
  const side = Math.max(0, Math.min(1, lateral))
  const left = stationField(distance, 39, 1201) * 0.65 + stationField(distance, 11, 1301) * 0.35
  const right = stationField(distance, 53, 1401) * 0.65 + stationField(distance, 14, 1501) * 0.35
  const age = mix(left, right, smooth(side))
  const broad = stationField(distance, 145, 1601) - 0.5
  const value = (0.90 + age * 0.16 + broad * 0.07) * (1 + getRoadAppearanceCorrection(distance, side))
  return [value * (1 + broad * 0.018), value, value * (1 - broad * 0.018)]
}

// 骨材の色むらと同じ周期で粗さを変え、四つのわだちを軽く磨耗させる。
export const getRoadSurfaceRoughness = (u: number, v: number) => {
  const lateral = wrap(u, 1)
  let track = 0
  for (const center of [0.16, 0.36, 0.64, 0.84]) {
    const weight = Math.max(0, 1 - Math.abs(lateral - center) / 0.055)
    track += smooth(weight)
  }
  const grain = field(u, v, 42, 61, 317) - 0.5
  return Math.max(0.72, Math.min(0.98, 0.89 + getRoadSurfaceTone(u, v) * 0.003 + grain * 0.035 - track * 0.045))
}

export const createRoadRoughnessPixels = (size = 256) => {
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const roughness = getRoadSurfaceRoughness((x + 0.5) / size, (y + 0.5) / size)
    const value = Math.round(roughness * 255)
    const index = (y * size + x) * 4
    pixels[index] = pixels[index + 1] = pixels[index + 2] = value
    pixels[index + 3] = 255
  }
  return pixels
}

// 骨材の微細な凹凸を色の粒と合わせる。横8m、縦12mを基準にした外観用の推定。
// 画像の行は下向きに増えるため、法線の縦成分はUVの向きに合わせて反転する。
export const createRoadNormalPixels = (size = ROAD_SURFACE_TEXTURE_SIZE) => {
  const heights = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size
    heights[y * size + x] = ((field(u, v, 42, 61, 317) - 0.5) * 0.002
      + (field(u, v, 112, 176, 2021) - 0.5) * 0.0035 + (hash(x, y, 811) - 0.5) * 0.0015) * 1.7
  }
  const pixels = new Uint8ClampedArray(size * size * 4)
  const heightAt = (x: number, y: number) => heights[wrap(y, size) * size + wrap(x, size)]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = -(heightAt(x + 1, y) - heightAt(x - 1, y)) * size / (2 * 8)
    const ny = (heightAt(x, y + 1) - heightAt(x, y - 1)) * size / (2 * 12)
    const length = Math.hypot(nx, ny, 1), i = (y * size + x) * 4
    pixels[i] = (nx / length * 0.5 + 0.5) * 255
    pixels[i + 1] = (ny / length * 0.5 + 0.5) * 255
    pixels[i + 2] = (1 / length * 0.5 + 0.5) * 255
    pixels[i + 3] = 255
  }
  return pixels
}
