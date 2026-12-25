import type { Matrix4 } from 'three'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

export type TreeTrunkKind = 'tree' | 'distant' | 'woodland'
export interface TreeTrunkInstance { matrix: Matrix4; kind: TreeTrunkKind }
type TreeTrunkColliderCell = { key: string; args: [Float32Array, Uint32Array] }

// 描画用の幹と同じローカル座標を使い、枝葉を含まない固定衝突面を作る。
const rings: Record<TreeTrunkKind, readonly (readonly [number, number])[]> = {
  tree: [[-0.22, 0.32], [0.24, 0.14], [1.65, 0.09], [3.05, 0.012]],
  distant: [[-0.25, 0.14], [2.55, 0.055]],
  woodland: [[-0.15, 0.36], [6, 0.16]],
}

const createTreeTrunkColliderSteps = function* (trees: readonly TreeTrunkInstance[], cellSize = 128):
  Generator<void, TreeTrunkColliderCell[], undefined> {
  if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('区画幅は正の有限値が必要です')
  const cells = new Map<string, { vertices: number[]; indices: number[] }>()
  const sides = 6
  for (let i = 0; i < trees.length; i += 1) {
    if (i > 0 && i % 32 === 0) yield
    const { matrix, kind } = trees[i]
    const m = matrix.elements, key = `${Math.floor(m[12] / cellSize)}:${Math.floor(m[14] / cellSize)}`
    let cell = cells.get(key)
    if (!cell) { cell = { vertices: [], indices: [] }; cells.set(key, cell) }
    const start = cell.vertices.length / 3, profile = rings[kind]
    for (const [y, radius] of profile) for (let side = 0; side < sides; side++) {
      const angle = side * Math.PI * 2 / sides, x = Math.cos(angle) * radius, z = Math.sin(angle) * radius
      cell.vertices.push(m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14])
    }
    for (let ring = 0; ring < profile.length - 1; ring++) for (let side = 0; side < sides; side++) {
      const a = start + ring * sides + side, b = start + ring * sides + (side + 1) % sides
      cell.indices.push(a, a + sides, b, b, a + sides, b + sides)
    }
    const top = start + (profile.length - 1) * sides
    for (let side = 1; side < sides - 1; side++) cell.indices.push(top, top + side + 1, top + side)
  }
  return [...cells].map(([key, { vertices, indices }]) => ({
    key, args: [Float32Array.from(vertices), Uint32Array.from(indices)] as [Float32Array, Uint32Array],
  }))
}

export const createTreeTrunkColliders = (trees: readonly TreeTrunkInstance[], cellSize = 128) =>
  finishIncrementalBuild(createTreeTrunkColliderSteps(trees, cellSize))

export const createTreeTrunkCollidersInSlices = (trees: readonly TreeTrunkInstance[], cellSize = 128,
  options: { maxSliceMs?: number; signal?: AbortSignal } = {}) =>
  runIncrementalBuild(createTreeTrunkColliderSteps(trees, cellSize), options)
