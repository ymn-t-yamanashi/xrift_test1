const hash = (x: number, z: number, seed: number) => {
  let value = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d) ^ seed
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295
}

const smooth = (t: number) => t * t * (3 - 2 * t)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const field = (x: number, z: number, scale: number, seed: number) => {
  const px = (x * 0.8 + z * 0.6) / scale
  const pz = (z * 0.8 - x * 0.6) / scale
  const ix = Math.floor(px), iz = Math.floor(pz)
  const u = smooth(px - ix), v = smooth(pz - iz)
  return mix(mix(hash(ix, iz, seed), hash(ix + 1, iz, seed), u),
    mix(hash(ix, iz + 1, seed), hash(ix + 1, iz + 1, seed), u), v)
}

// 地表の色むらを世界座標で連続させ、区画と路肩の境界で同じ色を使う。
// RGBは線形色空間のテクスチャ乗算係数。
export const getTerrainTint = (x: number, z: number): [number, number, number] => {
  const moisture = field(x, z, 165, 71) * 0.55 + field(x, z, 57, 193) * 0.30 + field(x, z, 19, 317) * 0.15
  const soil = field(x + 320, z - 170, 76, 503)
  const wet = Math.max(0, Math.min(1, (moisture - 0.5) * 2.1 + 0.5))
  return [
    mix(1.16, 0.73, wet) * mix(0.96, 1.04, soil),
    mix(1.04, 0.86, wet),
    mix(0.80, 0.77, wet) * mix(0.92, 1.08, soil),
  ]
}
