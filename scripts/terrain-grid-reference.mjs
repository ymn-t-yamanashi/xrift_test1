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

// 切り抜いた格子を独立に構築し、XZ平面の面積比で高さを求める。
export const referenceClippedTerrainHeight = (d, grid, points, index, x, z) => {
  const col = Math.floor((x - grid.minX) / grid.stepX), row = Math.floor((z - grid.minZ) / grid.stepZ)
  if (col < 0 || row < 0 || col >= grid.cellsX || row >= grid.cellsZ) return null
  const cross = (a, b, px, pz) => (b.x - a.x) * (pz - a.z) - (b.z - a.z) * (px - a.x)
  const surfaceHeight = (px, pz, ground) => {
    const shoulder = d.getTerrainShoulderSurfaceHeight(px, pz, points, index)
    return shoulder === null ? ground.height : Math.min(ground.height, shoulder - 0.01)
  }
  for (const triangle of d.getTerrainCellTriangles(grid, col, row, points, index)) {
    const corners = triangle.map(([u, v]) => {
      const vx = grid.minX + (2 * col + u) * grid.stepX / 2
      const vz = grid.minZ + (2 * row + v) * grid.stepZ / 2
      const ground = d.getTerrainHeight(vx, vz, points, index)
      return { x: vx, z: vz, y: surfaceHeight(vx, vz, ground), distance: ground.distanceToRoad
        - d.getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2 - d.WORLD_CONFIG.terrainRoadCutMargin
        + d.WORLD_CONFIG.terrainRoadCutOverlap }
    })
    const polygon = []
    for (let i = 0; i < 3; i++) {
      const a = corners[i], b = corners[(i + 1) % 3]
      if ((a.distance < 0) !== (b.distance < 0)) {
        const t = a.distance / (a.distance - b.distance)
        const px = a.x * (1 - t) + b.x * t, pz = a.z * (1 - t) + b.z * t
        polygon.push({ x: px, z: pz, y: surfaceHeight(px, pz, d.getTerrainHeight(px, pz, points, index)), distance: 0 })
      }
      if (b.distance >= 0) polygon.push(b)
    }
    const level = d.WORLD_CONFIG.terrainRoadCutOverlap
    const split = (vertices, above) => {
      const result = []
      for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i], b = vertices[(i + 1) % vertices.length]
        const insideA = above ? a.distance >= level : a.distance <= level
        const insideB = above ? b.distance >= level : b.distance <= level
        if (insideA !== insideB) {
          const t = (level - a.distance) / (b.distance - a.distance)
          const px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t
          result.push({ x: px, z: pz, y: surfaceHeight(px, pz, d.getTerrainHeight(px, pz, points, index)), distance: level })
        }
        if (insideB) result.push(b)
      }
      return result
    }
    const polygons = corners.every(p => p.distance >= level) ? [corners] : [split(polygon, false), split(polygon, true)]
    for (const face of polygons) for (let i = 1; i < face.length - 1; i++) {
      const [a, b, c] = [face[0], face[i], face[i + 1]]
      const area = cross(a, b, c.x, c.z)
      if (Math.abs(area) < 1e-12) continue
      const weights = [cross(b, c, x, z) / area, cross(c, a, x, z) / area, cross(a, b, x, z) / area]
      if (Math.min(...weights) >= -1e-8) return weights[0] * a.y + weights[1] * b.y + weights[2] * c.y
    }
  }
  return null
}
