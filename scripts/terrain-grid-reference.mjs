// 描画と同じ格子の三角形を平面として評価する検証用の独立した補間。
export const referenceTerrainTriangleHeight = (d, grid, points, index, x, z, cache = new Map()) => {
  const gx = (x - grid.minX) / grid.stepX, gz = (z - grid.minZ) / grid.stepZ
  const col = Math.floor(gx), row = Math.floor(gz)
  if (col < 0 || row < 0 || col >= grid.cellsX || row >= grid.cellsZ) throw new Error('地形範囲外です')
  const u = (gx - col) * 2, v = (gz - row) * 2
  for (const triangle of d.getTerrainCellTriangles(grid, col, row, points, index)) {
    const [a, b, c] = triangle
    const cross = (p, q, rx, rz) => (q[0] - p[0]) * (rz - p[1]) - (q[1] - p[1]) * (rx - p[0])
    const area = cross(a, b, c[0], c[1])
    const weights = [cross(b, c, u, v) / area, cross(c, a, u, v) / area, cross(a, b, u, v) / area]
    if (weights.some(w => w < -1e-7)) continue
    return triangle.reduce((sum, p, n) => {
      const hc = col * 2 + p[0], hr = row * 2 + p[1], key = `${hc}:${hr}`
      if (!cache.has(key)) cache.set(key, d.getTerrainHeight(grid.minX + hc * grid.stepX / 2,
        grid.minZ + hr * grid.stepZ / 2, points, index).height)
      return sum + weights[n] * cache.get(key)
    }, 0)
  }
  throw new Error('地形三角形が見つかりません')
}
