import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceDirectory = path.join(repositoryRoot, 'nihondaira-world', 'src')
const entry = `
  export { getRouteDistance, getRouteProgress } from './routeProgress.ts'
  export { PREVIOUS_ROUTE_START_OFFSET_METERS, ROAD_CENTERLINE_POINTS, ROUTE_LENGTH_METERS, ROUTE_POINTS } from './route.ts'
`

const bundle = await build({
  stdin: { contents: entry, resolveDir: sourceDirectory, sourcefile: 'route-progress-verification.mjs' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const output = bundle.outputFiles[0]
const moduleUrl = `data:text/javascript;base64,${Buffer.from(output.contents).toString('base64')}`
const { getRouteDistance, getRouteProgress, PREVIOUS_ROUTE_START_OFFSET_METERS, ROAD_CENTERLINE_POINTS, ROUTE_LENGTH_METERS, ROUTE_POINTS } = await import(moduleUrl)

const assertNear = (actual, expected, tolerance, message) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: expected ${expected}, got ${actual}`)
}

assert.equal(ROAD_CENTERLINE_POINTS.length, 699, '道路中心線の点数')
assert.equal(ROUTE_POINTS.length, 71, '100mアンカーの点数')
assert.equal(ROUTE_POINTS[0].distanceMeters, 0, '起点距離')
assert.equal(ROUTE_POINTS.at(-1).distanceMeters, ROUTE_LENGTH_METERS, '終点距離')

for (const point of ROAD_CENTERLINE_POINTS) {
  assertNear(getRouteDistance(point.x, point.z), point.distanceMeters, 0.01, `中心線 ${point.distanceMeters}m`)
}

let testedLaneOffsets = 0
for (let index = 1; index < ROAD_CENTERLINE_POINTS.length - 1; index += 1) {
  const previous = ROAD_CENTERLINE_POINTS[index - 1]
  const point = ROAD_CENTERLINE_POINTS[index]
  const next = ROAD_CENTERLINE_POINTS[index + 1]
  const dx = next.x - previous.x
  const dz = next.z - previous.z
  const length = Math.hypot(dx, dz) || 1

  for (const side of [-1, 1]) {
    const x = point.x - dz / length * 4.6 * side
    const z = point.z + dx / length * 4.6 * side
    assertNear(getRouteDistance(x, z), point.distanceMeters, 5, `道路端の位置 ${point.distanceMeters}m / side ${side}`)
    testedLaneOffsets += 1
  }
}

const getPointAtDistance = (distanceMeters) => {
  const index = ROAD_CENTERLINE_POINTS.findIndex((point, pointIndex) => pointIndex < ROAD_CENTERLINE_POINTS.length - 1
    && point.distanceMeters <= distanceMeters
    && ROAD_CENTERLINE_POINTS[pointIndex + 1].distanceMeters >= distanceMeters)
  const start = ROAD_CENTERLINE_POINTS[index]
  const end = ROAD_CENTERLINE_POINTS[index + 1]
  const fraction = (distanceMeters - start.distanceMeters) / (end.distanceMeters - start.distanceMeters)
  return {
    x: start.x + (end.x - start.x) * fraction,
    z: start.z + (end.z - start.z) * fraction,
  }
}

for (const point of ROUTE_POINTS) {
  const progress = getRouteProgress(point.x, point.z)
  assertNear(progress.distanceMeters, point.distanceMeters, 0.01, `距離アンカー ${point.distanceMeters}m`)
  assert.equal(progress.kilometerPostMeters, Math.round(point.distanceMeters / 100) * 100, `距離表示 ${point.distanceMeters}m`)
}

const nicknameCases = [
  [0, '通称未確認'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS, 'アンデス直線'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 200, 'S字'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 400, '小おでん'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 500, 'おでん屋コーナー'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 700, 'Z2コーナー'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 900, 'ヘアピン'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 1100, '２輪スリップ'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 2000, '料金所跡最終コーナー'],
]

for (const [distanceMeters, nickname] of nicknameCases) {
  const point = getPointAtDistance(distanceMeters)
  assert.equal(getRouteProgress(point.x, point.z).nickname, nickname, `通称境界 ${distanceMeters}m`)
}

const endpoint = getPointAtDistance(ROUTE_LENGTH_METERS)
const endpointProgress = getRouteProgress(endpoint.x, endpoint.z)
assertNear(endpointProgress.distanceMeters, ROUTE_LENGTH_METERS, 0.01, '終点での現在距離')
assert.equal(endpointProgress.kilometerPostMeters, Math.round(ROUTE_LENGTH_METERS / 100) * 100, '終点の距離標表示')

console.log(`位置計算検証成功: 中心線${ROAD_CENTERLINE_POINTS.length}点 / 距離アンカー${ROUTE_POINTS.length}点 / 道路端オフセット${testedLaneOffsets}方向 / 通称境界${nicknameCases.length}点 / 始点・終点`)
