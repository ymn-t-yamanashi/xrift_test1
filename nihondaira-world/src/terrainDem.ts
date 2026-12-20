import { TERRAIN_DEM_CORRECTION, TERRAIN_DEM_GRID, TERRAIN_DEM_RAW } from './terrainDemData'

const raw = TERRAIN_DEM_RAW
const correction = TERRAIN_DEM_CORRECTION

// 道路の既存縦断へ補正した地表。格子外では従来の地形を使用する。
export const getDemTerrainHeight = (x: number, z: number): number | undefined => {
  const { minX, minZ, step, width, depth } = TERRAIN_DEM_GRID
  const u = (x - minX) / step, v = (z - minZ) / step
  if (u < 0 || v < 0 || u > width - 1 || v > depth - 1) return undefined
  const column = Math.min(width - 2, Math.floor(u)), row = Math.min(depth - 2, Math.floor(v))
  const tx = u - column, tz = v - row, i = row * width + column
  const at = (index: number) => (raw[index] + correction[index]) / 10
  return (at(i) * (1 - tx) + at(i + 1) * tx) * (1 - tz)
    + (at(i + width) * (1 - tx) + at(i + width + 1) * tx) * tz
}
