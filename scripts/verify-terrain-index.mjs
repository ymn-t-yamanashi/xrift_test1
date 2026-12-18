import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = join(scriptDirectory, '..')
const projectRoot = join(repositoryRoot, 'nihondaira-world')
const require = createRequire(join(projectRoot, 'package.json'))
const typescript = require('typescript')
const spatialIndexSource = readFileSync(join(projectRoot, 'src/routeSpatialIndex.ts'), 'utf8')
const { outputText } = typescript.transpileModule(spatialIndexSource, {
  compilerOptions: {
    module: typescript.ModuleKind.ESNext,
    target: typescript.ScriptTarget.ES2022,
  },
})
const spatialIndexModule = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
const routeSource = readFileSync(join(projectRoot, 'src/route.ts'), 'utf8')
const pointBlock = routeSource.match(/export const ROAD_CENTERLINE_POINTS:[^{]+\[([\s\S]*?)\n\]/)?.[1]
assert.ok(pointBlock, '道路中心線が見つかりません')
const points = [...pointBlock.matchAll(/\{ distanceMeters: ([\d.]+), x: ([-\d.]+), y: ([-\d.]+), z: ([-\d.]+) \}/g)]
  .map(([, distanceMeters, x, y, z]) => ({
    distanceMeters: Number(distanceMeters),
    x: Number(x),
    y: Number(y),
    z: Number(z),
  }))
assert.ok(points.length > 1000, `中心線点数が不足しています: ${points.length}`)

const { createRouteSegmentIndex, getNearestRouteProjection } = spatialIndexModule
const index = createRouteSegmentIndex(points)
const linearProjection = (x, z) => {
  let nearestDistanceSquared = Number.POSITIVE_INFINITY
  let nearestHeight = points[0].y
  let nearestDistanceMeters = points[0].distanceMeters
  for (let segmentIndex = 0; segmentIndex < points.length - 1; segmentIndex += 1) {
    const start = points[segmentIndex]
    const end = points[segmentIndex + 1]
    const dx = end.x - start.x
    const dz = end.z - start.z
    const lengthSquared = dx * dx + dz * dz
    const fraction = lengthSquared === 0
      ? 0
      : Math.min(1, Math.max(0, ((x - start.x) * dx + (z - start.z) * dz) / lengthSquared))
    const deltaX = x - (start.x + dx * fraction)
    const deltaZ = z - (start.z + dz * fraction)
    const distanceSquared = deltaX * deltaX + deltaZ * deltaZ
    if (distanceSquared < nearestDistanceSquared) {
      nearestDistanceSquared = distanceSquared
      nearestHeight = start.y + (end.y - start.y) * fraction
      nearestDistanceMeters = start.distanceMeters + (end.distanceMeters - start.distanceMeters) * fraction
    }
  }
  return { nearestDistance: Math.sqrt(nearestDistanceSquared), nearestHeight, nearestDistanceMeters }
}

const queries = []
for (let pointIndex = 0; pointIndex < points.length; pointIndex += 29) {
  const previous = points[Math.max(0, pointIndex - 1)]
  const point = points[pointIndex]
  const next = points[Math.min(points.length - 1, pointIndex + 1)]
  const dx = next.x - previous.x
  const dz = next.z - previous.z
  const length = Math.hypot(dx, dz) || 1
  const normal = { x: -dz / length, z: dx / length }
  for (const offset of [-250, -60, -8, 0, 8, 60, 250]) {
    queries.push({ x: point.x + normal.x * offset, z: point.z + normal.z * offset })
  }
}

let seed = 0x1a2b3c4d
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 0x100000000
}
const minX = Math.min(...points.map((point) => point.x))
const maxX = Math.max(...points.map((point) => point.x))
const minZ = Math.min(...points.map((point) => point.z))
const maxZ = Math.max(...points.map((point) => point.z))
for (let sample = 0; sample < 500; sample += 1) {
  queries.push({
    x: minX - 150 + random() * (maxX - minX + 300),
    z: minZ - 150 + random() * (maxZ - minZ + 300),
  })
}

let maximumDistanceError = 0
let maximumHeightError = 0
let maximumRouteDistanceError = 0
const indexedStart = performance.now()
const indexedResults = queries.map((query) => getNearestRouteProjection(query.x, query.z, points, index))
const indexedMilliseconds = performance.now() - indexedStart
const linearStart = performance.now()
const expectedResults = queries.map((query) => linearProjection(query.x, query.z))
const linearMilliseconds = performance.now() - linearStart
for (let queryIndex = 0; queryIndex < queries.length; queryIndex += 1) {
  const query = queries[queryIndex]
  const indexed = indexedResults[queryIndex]
  const expected = expectedResults[queryIndex]
  const distanceError = Math.abs(indexed.nearestDistance - expected.nearestDistance)
  const heightError = Math.abs(indexed.nearestHeight - expected.nearestHeight)
  const routeDistanceError = Math.abs(indexed.nearestDistanceMeters - expected.nearestDistanceMeters)
  maximumDistanceError = Math.max(maximumDistanceError, distanceError)
  maximumHeightError = Math.max(maximumHeightError, heightError)
  maximumRouteDistanceError = Math.max(maximumRouteDistanceError, routeDistanceError)
  assert.ok(distanceError < 1e-8, `最短距離が全走査と一致しません: ${JSON.stringify(query)}`)
  assert.ok(heightError < 1e-8, `補間標高が全走査と一致しません: ${JSON.stringify(query)}`)
  assert.ok(routeDistanceError < 1e-8, `沿道距離が全走査と一致しません: ${JSON.stringify(query)}`)
}

console.log(`地形用空間索引検証成功: 中心線${points.length}点 / 比較${queries.length}地点 / 全走査との差 距離${maximumDistanceError}m・標高${maximumHeightError}m・沿道距離${maximumRouteDistanceError}m / 索引${indexedMilliseconds.toFixed(1)}ms・全走査${linearMilliseconds.toFixed(1)}ms`)
