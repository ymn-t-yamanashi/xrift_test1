import { Vector3 } from 'three'
import type { SpatialInstance } from './spatialInstances'

export const TREE_RETAINED_FRACTION = 2 / 3
// 2/3の本数にしても、合計の樹冠面積が概ね保たれる倍率。
export const TREE_SIZE_MULTIPLIER = Math.sqrt(3 / 2)

const score = (x: number, z: number, salt: number) => {
  let value = Math.imul(Math.round(x * 4), 0x45d9f3b)
    ^ Math.imul(Math.round(z * 4), 0x27d4eb2d) ^ Math.imul(salt + 1, 0x165667b1)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return (value ^ (value >>> 16)) >>> 0
}

// 空間的に散らしたまま、各集団の本数を正確に約2/3へ減らす。
export const retainAndEnlargeTreePopulation = <T>(
  entries: readonly T[], getPosition: (entry: T) => { x: number; z: number },
  enlarge: (entry: T, multiplier: number) => T, salt = 0,
): T[] => {
  const keepCount = Math.floor(entries.length * TREE_RETAINED_FRACTION)
  if (keepCount === 0) return []
  const ranked = entries.map((entry, index) => {
    const position = getPosition(entry)
    if (!Number.isFinite(position.x) || !Number.isFinite(position.z)) throw new RangeError('樹木位置が不正です')
    return { index, score: score(position.x, position.z, salt) }
  }).sort((a, b) => a.score - b.score || a.index - b.index)
  const retained = new Set(ranked.slice(0, keepCount).map(({ index }) => index))
  return entries.flatMap((entry, index) => retained.has(index) ? [enlarge(entry, TREE_SIZE_MULTIPLIER)] : [])
}

export const retainAndEnlargeSpatialTrees = (instances: readonly SpatialInstance[], salt = 0) => {
  const multiplier = new Vector3(TREE_SIZE_MULTIPLIER, TREE_SIZE_MULTIPLIER, TREE_SIZE_MULTIPLIER)
  return retainAndEnlargeTreePopulation(instances,
    ({ matrix }) => ({ x: matrix.elements[12], z: matrix.elements[14] }),
    (instance) => ({ ...instance, matrix: instance.matrix.clone().scale(multiplier) }), salt)
}
