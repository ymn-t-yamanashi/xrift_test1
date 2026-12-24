import type { MeshStandardMaterial } from 'three'

// 草地と林床の色を手続き生成する。24mの周期境界を滑らかにつなぐ。
export const TERRAIN_TEXTURE_SIZE = 512
export const TERRAIN_TEXTURE_METERS = 24

// 地形の頂点UVと同じ座標を位置から求め、モバイルのUVバッファを省く。
export const useWorldTerrainUv = (material: MeshStandardMaterial) => {
  material.customProgramCacheKey = () => 'terrain-world-uv'
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_MAP
        vMapUv = (mapTransform * vec3(position.xz / ${TERRAIN_TEXTURE_METERS.toFixed(1)}, 1.0)).xy;
      #endif`)
  }
}

const hash = (x: number, y: number, seed: number) => {
  let value = Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d) ^ seed
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295
}
const wrap = (value: number, period: number) => ((value % period) + period) % period
const smooth = (t: number) => t * t * (3 - 2 * t)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const field = (u: number, v: number, nx: number, ny: number, seed: number) => {
  const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y)
  const fx = smooth(x - ix), fy = smooth(y - iy)
  const at = (dx: number, dy: number) => hash(wrap(ix + dx, nx), wrap(iy + dy, ny), seed)
  return mix(mix(at(0, 0), at(1, 0), fx), mix(at(0, 1), at(1, 1), fx), fy)
}

// 土の露出と草の濃淡を連続した形で混ぜ、細い筋で草の向きを出す。
export const getTerrainSurfaceColor = (u: number, v: number): [number, number, number] => {
  const warp = field(u, v, 7, 8, 71) - 0.5
  const soil = field(u + warp * 0.045, v + warp * 0.035, 9, 11, 193)
  const dry = Math.max(0, Math.min(1, (soil - 0.42) * 2.1))
  const clump = field(u + warp * 0.02, v, 37, 43, 317) - 0.5
  const blades = field(u + warp * 0.009, v, 181, 83, 503) - 0.5
  const grain = field(u, v, 251, 239, 811) - 0.5
  const detail = clump * 13 + blades * 16 + grain * 9
  return [mix(70, 104, dry) + detail, mix(94, 91, dry) + detail, mix(55, 64, dry) + detail * 0.75]
}

export const createTerrainSurfacePixels = () => {
  const size = TERRAIN_TEXTURE_SIZE
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const color = getTerrainSurfaceColor((x + 0.5) / size, (y + 0.5) / size)
    const grain = (hash(x, y, 997) - 0.5) * 9
    const index = (y * size + x) * 4
    pixels[index] = color[0] + grain
    pixels[index + 1] = color[1] + grain
    pixels[index + 2] = color[2] + grain
    pixels[index + 3] = 255
  }
  return pixels
}

// 色模様と同じ草株・土の分布を使い、数cmの凹凸を作る。
export const getTerrainMicroHeight = (u: number, v: number) => {
  const warp = field(u, v, 7, 8, 71) - 0.5
  const soil = field(u + warp * 0.045, v + warp * 0.035, 9, 11, 193)
  const grass = 1 - Math.max(0, Math.min(1, (soil - 0.42) * 2.1))
  const clump = field(u + warp * 0.02, v, 37, 43, 317) - 0.5
  const blades = field(u + warp * 0.009, v, 181, 83, 503) - 0.5
  const grain = field(u, v, 251, 239, 811) - 0.5
  return clump * 0.048 + blades * (0.008 + grass * 0.028) + grain * 0.008
}

export const createTerrainNormalPixels = (size = TERRAIN_TEXTURE_SIZE) => {
  const heights = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    heights[y * size + x] = getTerrainMicroHeight((x + 0.5) / size, (y + 0.5) / size)
  }
  const pixels = new Uint8ClampedArray(size * size * 4)
  const at = (x: number, y: number) => heights[wrap(y, size) * size + wrap(x, size)]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = -(at(x + 1, y) - at(x - 1, y)) * size / (2 * TERRAIN_TEXTURE_METERS)
    const ny = (at(x, y + 1) - at(x, y - 1)) * size / (2 * TERRAIN_TEXTURE_METERS)
    const length = Math.hypot(nx, ny, 1), i = (y * size + x) * 4
    pixels[i] = (nx / length * 0.5 + 0.5) * 255
    pixels[i + 1] = (ny / length * 0.5 + 0.5) * 255
    pixels[i + 2] = (1 / length * 0.5 + 0.5) * 255
    pixels[i + 3] = 255
  }
  return pixels
}
