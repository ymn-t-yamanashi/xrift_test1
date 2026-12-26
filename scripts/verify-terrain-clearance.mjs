import fs from 'node:fs'
import { readRoadWidthProfile } from './read-road-width-profile.mjs'

const routeSource = fs.readFileSync(new URL('../nihondaira-world/src/route.ts', import.meta.url), 'utf8')
const constantsSource = fs.readFileSync(new URL('../nihondaira-world/src/constants.ts', import.meta.url), 'utf8')
const worldSource = ['World.tsx', 'terrainGeometry.ts']
  .map(file => fs.readFileSync(new URL(`../nihondaira-world/src/${file}`, import.meta.url), 'utf8')).join('\n')
const centerlineBlock = routeSource.match(/export const ROAD_CENTERLINE_POINTS[^=]*= \[(.*?)\] as const/s)?.[1] ?? ''
const rawPoints = [...centerlineBlock.matchAll(/\{ distanceMeters: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+), z: ([\d.-]+) \}/g)]
  .map((match) => ({ distance: Number(match[1]), x: Number(match[2]), y: Number(match[3]), z: Number(match[4]) }))
const cellSize = Number(constantsSource.match(/terrainCellSize: ([\d.]+)/)?.[1])
const cutMargin = Number(constantsSource.match(/terrainRoadCutMargin: ([\d.]+)/)?.[1])
const roadWidthProfile = readRoadWidthProfile(constantsSource).map(({ distance, width }) => ({ from: distance, width }))
const roadWidthAtDistance = (distance) => roadWidthProfile.reduce(
  (width, segment) => distance >= segment.from ? segment.width : width,
  roadWidthProfile[0]?.width ?? Number.NaN,
)
const shoulderWidthPerSide = Number(constantsSource.match(/export const ROAD_SHOULDER_WIDTH_PER_SIDE_METERS = ([\d.]+)/)?.[1])
const roadSurfaceWidthAtDistance = (distance) => roadWidthAtDistance(distance) + shoulderWidthPerSide * 2
const points = []
for (let index = 0; index < rawPoints.length; index += 1) {
  const point = rawPoints[index]
  const next = rawPoints[index + 1]
  points.push(point)
  if (!next) continue
  for (const segment of roadWidthProfile.slice(1)) {
    if (segment.from <= point.distance || segment.from >= next.distance) continue
    const fraction = (segment.from - point.distance) / (next.distance - point.distance)
    points.push({
      distance: segment.from,
      x: point.x + (next.x - point.x) * fraction,
      y: point.y + (next.y - point.y) * fraction,
      z: point.z + (next.z - point.z) * fraction,
    })
  }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

assert(points.length >= 600, `道路中心線が不足しています: ${points.length}点`)
assert(Number.isFinite(cellSize) && cellSize <= 7, `地形グリッドが粗すぎます: ${cellSize}m`)
assert(Number.isFinite(cutMargin) && cutMargin > 0, '道路周囲の地形カット幅がありません')
assert(shoulderWidthPerSide === 0.5 && worldSource.includes('getRoadSurfaceWidthAtDistance(point.distanceMeters)'),
  '代表幅員から暫定配分した路肩が道路断面に反映されていません')
assert(roadWidthProfile.length === 2 && roadWidthProfile[0].width === 6
  && roadWidthProfile[1].from === 5719.113 && roadWidthProfile[1].width === 7,
'道路交通センサスの幅員プロファイルがありません')
assert(worldSource.includes('const appendTerrainTriangle')
  && worldSource.includes('const clearance = (i: number) => roadClearances[i]')
  && worldSource.includes('getClippedEdgeVertex(a, b, level)'), '地形が道路回廊でクリップされていません')
const shoulderSource = fs.readFileSync(new URL('../nihondaira-world/src/terrainShoulder.ts', import.meta.url), 'utf8')
assert(worldSource.includes('appendTerrainShoulderSurface(points, routeSegmentIndex')
  && fs.readFileSync(new URL('../nihondaira-world/src/terrainShoulderSurface.ts', import.meta.url), 'utf8').includes('appendTerrainShoulderSteps(points, side')
  && shoulderSource.includes('const outerOffset = edge + WORLD_CONFIG.terrainRoadCutMargin')
  && shoulderSource.includes('const innerOffset = edge - 0.15'), '道路脇の地形ショルダーがありません')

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
  let nearestDistanceMeters = points[0].distance
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]
    const end = points[index + 1]
    const dx = end.x - start.x
    const dz = end.z - start.z
    const lengthSquared = dx * dx + dz * dz
    const fraction = lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - start.x) * dx + (z - start.z) * dz) / lengthSquared))
    const distance = Math.hypot(x - start.x - dx * fraction, z - start.z - dz * fraction)
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearestDistanceMeters = start.distance + (end.distance - start.distance) * fraction
    }
  }
  return { distance: nearestDistance, distanceMeters: nearestDistanceMeters }
}

for (let index = 0; index < distances.length; index += 1) {
  const x = originX + (index % (cellsX + 1)) * stepX
  const z = originZ + Math.floor(index / (cellsX + 1)) * stepZ
  distances[index] = nearestRouteDistance(x, z).distance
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

const getMiterNormal = (index) => {
  if (index === 0 || index === points.length - 1) return getNormal(index)
  const previous = points[index - 1]
  const point = points[index]
  const next = points[index + 1]
  const incomingLength = Math.hypot(point.x - previous.x, point.z - previous.z) || 1
  const outgoingLength = Math.hypot(next.x - point.x, next.z - point.z) || 1
  const incomingNormal = { x: -(point.z - previous.z) / incomingLength, z: (point.x - previous.x) / incomingLength }
  const outgoingNormal = { x: -(next.z - point.z) / outgoingLength, z: (next.x - point.x) / outgoingLength }
  const bisectorLength = Math.hypot(incomingNormal.x + outgoingNormal.x, incomingNormal.z + outgoingNormal.z)
  if (bisectorLength < 0.001) return outgoingNormal
  const x = (incomingNormal.x + outgoingNormal.x) / bisectorLength
  const z = (incomingNormal.z + outgoingNormal.z) / bisectorLength
  const alignment = Math.max(0.25, Math.abs(x * incomingNormal.x + z * incomingNormal.z))
  const scale = Math.min(4, 1 / alignment)
  return { x: x * scale, z: z * scale }
}

let maximumRoadEdgeDistance = 0
let maximumAtMeters = 0
for (let index = 0; index < points.length - 1; index += 1) {
  const start = points[index]
  const end = points[index + 1]
  const startNormal = getMiterNormal(index)
  const endNormal = getMiterNormal(index + 1)
  const startWidth = roadSurfaceWidthAtDistance(start.distance)
  const endWidth = roadSurfaceWidthAtDistance(end.distance)
  const startOffsetX = startNormal.x * startWidth / 2
  const startOffsetZ = startNormal.z * startWidth / 2
  const endOffsetX = endNormal.x * endWidth / 2
  const endOffsetZ = endNormal.z * endWidth / 2
  const alongSamples = 100
  const acrossSamples = 92

  for (let along = 0; along <= alongSamples; along += 1) {
    const fraction = along / alongSamples
    const centerX = start.x + (end.x - start.x) * fraction
    const centerZ = start.z + (end.z - start.z) * fraction
    const distanceMeters = start.distance + (end.distance - start.distance) * fraction
    const offsetX = startOffsetX + (endOffsetX - startOffsetX) * fraction
    const offsetZ = startOffsetZ + (endOffsetZ - startOffsetZ) * fraction
    const roadWidth = startWidth + (endWidth - startWidth) * fraction

    for (let across = 0; across <= acrossSamples; across += 1) {
      const side = across / (acrossSamples / 2) - 1
      const x = centerX + offsetX * side
      const z = centerZ + offsetZ * side
      const field = interpolateDistanceField(x, z)
      const roadEdgeDistance = field - roadWidth / 2
      if (roadEdgeDistance > maximumRoadEdgeDistance) {
        maximumRoadEdgeDistance = roadEdgeDistance
        maximumAtMeters = distanceMeters
      }
    }
  }
}

assert(maximumRoadEdgeDistance < cutMargin - 0.2,
  `道路面が地形カット範囲を越えます: 道路端からの最大距離${maximumRoadEdgeDistance.toFixed(3)}m / カット余裕${cutMargin.toFixed(3)}m / ${maximumAtMeters.toFixed(1)}m地点`)
console.log(`道路・地形クリアランス: 中心線${points.length}点 / 地形${stepX.toFixed(2)}m格子 / 幅員6m/7m / 道路端からの最大距離${maximumRoadEdgeDistance.toFixed(2)}m / カット余裕${cutMargin.toFixed(2)}m / 境界余裕${(cutMargin - maximumRoadEdgeDistance).toFixed(2)}m（${maximumAtMeters.toFixed(0)}m地点）`)
