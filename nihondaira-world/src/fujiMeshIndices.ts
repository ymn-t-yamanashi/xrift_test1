// 元格子の形状と色の差が小さい部分だけをまとめ、細かい区画との境界を接続する。
export const FUJI_MESH_HEIGHT_ERROR_METERS = 15
export const FUJI_MESH_COLOR_ERROR = 0.018

export const createFujiMeshIndices = (
  axis: readonly number[], heights: Int16Array, positions: readonly number[], colors: readonly number[],
) => {
  const size = axis.length, missing = -32768, indices: number[] = []
  if (size % 2 !== 1 || heights.length !== size * size) throw new Error('富士山の格子が不正です')
  const blocks = (size - 1) / 2
  const coarse = new Uint8Array(blocks * blocks)
  const valid = (x: number, z: number) =>
    Math.hypot((axis[x] + axis[x + 1]) / 2, (axis[z] + axis[z + 1]) / 2) <= 13000
    && [z * size + x, z * size + x + 1, (z + 1) * size + x, (z + 1) * size + x + 1]
      .every(i => heights[i] !== missing)
  const distanceToAxis = (lo: number, hi: number) => lo > 0 ? lo : hi < 0 ? -hi : 0
  for (let bz = 0; bz < blocks; bz++) for (let bx = 0; bx < blocks; bx++) {
    const x = bx * 2, z = bz * 2
    // 山頂付近と欠損のある区画は元の格子を保持する。
    if (Math.hypot(distanceToAxis(axis[x], axis[x + 2]), distanceToAxis(axis[z], axis[z + 2])) < 3000
      || ![valid(x, z), valid(x + 1, z), valid(x, z + 1), valid(x + 1, z + 1)].every(Boolean)) continue
    const a = z * size + x, b = a + 2, c = a + 2 * size, d = c + 2
    let acceptable = true
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) {
      const u = (axis[x + i] - axis[x]) / (axis[x + 2] - axis[x])
      const v = (axis[z + j] - axis[z]) / (axis[z + 2] - axis[z])
      const weights = u + v <= 1 ? [1 - u - v, u, v, 0] : [0, 1 - v, 1 - u, u + v - 1]
      const corners = [a, b, c, d], actual = (z + j) * size + x + i
      const height = corners.reduce((sum, k, n) => sum + positions[k * 3 + 1] * weights[n], 0)
      if (Math.abs(height - positions[actual * 3 + 1]) > FUJI_MESH_HEIGHT_ERROR_METERS) acceptable = false
      for (let channel = 0; channel < 3; channel++) {
        const color = corners.reduce((sum, k, n) => sum + colors[k * 3 + channel] * weights[n], 0)
        if (Math.abs(color - colors[actual * 3 + channel]) > FUJI_MESH_COLOR_ERROR) acceptable = false
      }
    }
    coarse[bz * blocks + bx] = Number(acceptable)
  }
  const isCoarse = (x: number, z: number) =>
    x < 0 || z < 0 || x >= blocks || z >= blocks || coarse[z * blocks + x] === 1
  for (let bz = 0; bz < blocks; bz++) for (let bx = 0; bx < blocks; bx++) {
    const x = bx * 2, z = bz * 2
    if (!coarse[bz * blocks + bx]) {
      for (let j = z; j < z + 2; j++) for (let i = x; i < x + 2; i++) {
        if (!valid(i, j)) continue
        const a = j * size + i, b = a + 1, c = a + size, d = c + 1
        indices.push(a, c, b, b, c, d)
      }
      continue
    }
    const a = z * size + x, b = a + 2, c = a + size * 2, d = c + 2, center = a + size + 1
    const top = !isCoarse(bx, bz - 1), left = !isCoarse(bx - 1, bz)
    const bottom = !isCoarse(bx, bz + 1), right = !isCoarse(bx + 1, bz)
    if (!top && !left && !bottom && !right) {
      indices.push(a, c, b, b, c, d)
    } else {
      const edge = [a, ...(left ? [a + size] : []), c, ...(bottom ? [c + 1] : []),
        d, ...(right ? [b + size] : []), b, ...(top ? [a + 1] : [])]
      for (let i = 0; i < edge.length; i++) indices.push(center, edge[i], edge[(i + 1) % edge.length])
    }
  }
  return indices
}
