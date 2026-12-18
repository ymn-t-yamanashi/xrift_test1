import fs from 'node:fs'

const routeSource = fs.readFileSync(new URL('../nihondaira-world/src/route.ts', import.meta.url), 'utf8')
const constantsSource = fs.readFileSync(new URL('../nihondaira-world/src/constants.ts', import.meta.url), 'utf8')
const worldSource = fs.readFileSync(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
const centerlineBlock = routeSource.match(/export const ROAD_CENTERLINE_POINTS[^=]*= \[(.*?)\] as const/s)?.[1] ?? ''
const points = [...centerlineBlock.matchAll(/\{ distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+) \}/g)]
  .map((match) => ({ distance: Number(match[1]), x: Number(match[2]), y: Number(match[3]), z: Number(match[4]) }))
const cellSize = Number(constantsSource.match(/terrainCellSize: ([\d.]+)/)?.[1])
const cutMargin = Number(constantsSource.match(/terrainRoadCutMargin: ([\d.]+)/)?.[1])
const roadWidth = Number(constantsSource.match(/roadWidth: ([\d.]+)/)?.[1])
const assert = (condition, message) => { if (!condition) throw new Error(message) }

assert(points.length >= 600, `道路中心線が不足しています: ${points.length}点`)
assert(Number.isFinite(cellSize) && cellSize <= 7, `地形グリッドが粗すぎます: ${cellSize}m`)
assert(Number.isFinite(cutMargin) && cutMargin > 0, '道路周囲の地形カット幅がありません')
assert(worldSource.includes('const appendTerrainTriangle')
  && worldSource.includes('roadDistances[current] >= roadCutDistance')
  && worldSource.includes('getClippedEdgeVertex(current, next)'), '地形が道路回廊でクリップされていません')
assert(worldSource.includes('const appendRoadShoulder')
  && worldSource.includes('appendRoadShoulder(1)')
  && worldSource.includes('appendRoadShoulder(-1)')
  && worldSource.includes('WORLD_CONFIG.roadWidth / 2 - 0.15')
  && worldSource.includes('const outerOffset = roadCutDistance'), '道路脇の地形ショルダーがありません')

const roadCutDistance = roadWidth / 2 + cutMargin
const bounds = {
  minX: Math.min(...points.map((point) => point.x)),
  maxX: Math.max(...points.map((point) => point.x)),
  minZ: Math.min(...points.map((point) => point.z)),
  maxZ: Math.max(...points.map((point) => point.z)),
}
const width = bounds.maxX - bounds.minX + 240
const depth = bounds.maxZ - bounds.minZ + 240
const cellsX = Math.ceil(width / cellSize)
const cellsZ = Math.ceil(depth / cellSize)
const stepX = width / cellsX
const stepZ = depth / cellsZ
const originX = (bounds.minX + bounds.maxX) / 2 - width / 2
const originZ = (bounds.minZ + bounds.maxZ) / 2 - depth / 2
const distances = new Float32Array((cellsX + 1) * (cellsZ + 1))

const nearestRouteDistance = (x, z) => {
  let nearestDistance = Number.POSITIVE_INFINITY
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]
    const end = points[index + 1]
    const dx = end.x - start.x
    const dz = end.z - start.z
    const lengthSquared = dx * dx + dz * dz
    const fraction = lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - start.x) * dx + (z - start.z) * dz) / lengthSquared))
    nearestDistance = Math.min(nearestDistance, Math.hypot(x - start.x - dx * fraction, z - start.z - dz * fraction))
  }
  return nearestDistance
}

for (let index = 0; index < distances.length; index += 1) {
  const x = originX + (index % (cellsX + 1)) * stepX
  const z = originZ + Math.floor(index / (cellsX + 1)) * stepZ
  distances[index] = nearestRouteDistance(x, z)
}

const interpolateDistanceField = (x, z) => {
  const gridX = (x - originX) / stepX
  const gridZ = (z - originZ) / stepZ
  const cellX = Math.max(0, Math.min(cellsX - 1, Math.floor(gridX)))
  const cellZ = Math.max(0, Math.min(cellsZ - 1, Math.floor(gridZ)))
  const u = gridX - cellX
  const v = gridZ - cellZ
  const current = cellZ * (cellsX + 1) + cellX
  const nextRow = current + cellsX + 1
  const topLeft = distances[current]
  const bottomLeft = distances[nextRow]
  const topRight = distances[current + 1]
  const bottomRight = distances[nextRow + 1]
  return u + v <= 1
    ? topLeft + (topRight - topLeft) * u + (bottomLeft - topLeft) * v
    : bottomRight + (bottomLeft - bottomRight) * (1 - u) + (topRight - bottomRight) * (1 - v)
}

const getNormal = (index) => {
  const previous = points[Math.max(0, index - 1)]
  const next = points[Math.min(points.length - 1, index + 1)]
  const dx = next.x - previous.x
  const dz = next.z - previous.z
  const length = Math.hypot(dx, dz) || 1
  return { x: -dz / length, z: dx / length }
}

let maximumRoadField = 0
let maximumAtMeters = 0
for (let index = 0; index < points.length - 1; index += 1) {
  const start = points[index]
  const end = points[index + 1]
  const startNormal = getNormal(index)
  const endNormal = getNormal(index + 1)
  const alongSamples = 100
  const acrossSamples = 92

  for (let along = 0; along <= alongSamples; along += 1) {
    const fraction = along / alongSamples
    const centerX = start.x + (end.x - start.x) * fraction
    const centerZ = start.z + (end.z - start.z) * fraction
    const normalX = startNormal.x + (endNormal.x - startNormal.x) * fraction
    const normalZ = startNormal.z + (endNormal.z - startNormal.z) * fraction

    for (let across = 0; across <= acrossSamples; across += 1) {
      const side = across / (acrossSamples / 2) - 1
      const x = centerX + normalX * roadWidth / 2 * side
      const z = centerZ + normalZ * roadWidth / 2 * side
      const field = interpolateDistanceField(x, z)
      if (field > maximumRoadField) {
        maximumRoadField = field
        maximumAtMeters = start.distance + (end.distance - start.distance) * fraction
      }
    }
  }
}

assert(maximumRoadField < roadCutDistance - 0.2,
  `道路面が地形カット範囲を越えます: 最大${maximumRoadField.toFixed(3)}m / カット${roadCutDistance.toFixed(3)}m`)
console.log(`道路・地形クリアランス: 中心線${points.length}点 / 地形${stepX.toFixed(2)}m格子 / 道路全幅 / 最大距離場${maximumRoadField.toFixed(2)}m / カット境界${roadCutDistance.toFixed(2)}m / 余裕${(roadCutDistance - maximumRoadField).toFixed(2)}m（${maximumAtMeters.toFixed(0)}m地点）`)
