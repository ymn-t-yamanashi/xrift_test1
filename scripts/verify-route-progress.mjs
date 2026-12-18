import assert from 'node:assert/strict'
import fs from 'node:fs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceDirectory = path.join(repositoryRoot, 'nihondaira-world', 'src')
const minimapSource = fs.readFileSync(path.join(sourceDirectory, 'components', 'RouteMinimap.tsx'), 'utf8')
const worldSource = fs.readFileSync(path.join(sourceDirectory, 'World.tsx'), 'utf8')
const entry = `
  export { getRouteDistance, getRouteProgress } from './routeProgress.ts'
  export { getRouteMapPosition, ROUTE_MAP_VIEW_HEIGHT, ROUTE_MAP_VIEW_WIDTH } from './routeMap.ts'
  export { getGuardrailPostDistances, GUARDRAIL_POST_SPACING_METERS } from './roadFixtures.ts'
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
const { getRouteDistance, getRouteMapPosition, getRouteProgress, getGuardrailPostDistances, GUARDRAIL_POST_SPACING_METERS, PREVIOUS_ROUTE_START_OFFSET_METERS, ROAD_CENTERLINE_POINTS, ROUTE_LENGTH_METERS, ROUTE_MAP_VIEW_HEIGHT, ROUTE_MAP_VIEW_WIDTH, ROUTE_POINTS } = await import(moduleUrl)

const assertNear = (actual, expected, tolerance, message) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: expected ${expected}, got ${actual}`)
}

assert.ok(ROAD_CENTERLINE_POINTS.length > 1000, '道路中心線にOSMの道路形状が追加されていません')
assert.equal(ROUTE_POINTS.length, 71, '100mアンカーの点数')
assert.equal(ROUTE_POINTS[0].distanceMeters, 0, '起点距離')
assert.equal(ROUTE_POINTS.at(-1).distanceMeters, ROUTE_LENGTH_METERS, '終点距離')
const kilometerPostDistances = ROUTE_POINTS
  .filter((point) => point.distanceMeters % 100 === 0)
  .map((point) => point.distanceMeters)
const expectedKilometerPostDistances = Array.from(
  { length: Math.floor(ROUTE_LENGTH_METERS / 100) + 1 },
  (_, index) => index * 100,
)
assert.deepEqual(kilometerPostDistances, expectedKilometerPostDistances, '距離標の100m間隔')
assert.ok(worldSource.includes('<KilometerPosts points={ROUTE_POINTS} />'), 'ワールドへ距離標が配置されていません')
assert.ok(worldSource.includes('point.distanceMeters % 100 === 0'), '距離標の100m配置条件がありません')
const guardrailPostDistances = getGuardrailPostDistances(ROUTE_LENGTH_METERS)
assert.equal(GUARDRAIL_POST_SPACING_METERS, 4, 'ガードレール支柱の基準間隔')
assert.equal(guardrailPostDistances[0], 4, 'ガードレール最初の支柱位置')
assert.equal(guardrailPostDistances.length, Math.floor(ROUTE_LENGTH_METERS / GUARDRAIL_POST_SPACING_METERS), 'ガードレール支柱の総地点数')
assert.equal(guardrailPostDistances.at(-1), Math.floor(ROUTE_LENGTH_METERS / GUARDRAIL_POST_SPACING_METERS) * GUARDRAIL_POST_SPACING_METERS, 'ガードレール最後の支柱位置')
assert.ok(guardrailPostDistances.every((distance, index) => distance % GUARDRAIL_POST_SPACING_METERS === 0 && (index === 0 || distance - guardrailPostDistances[index - 1] === GUARDRAIL_POST_SPACING_METERS)), 'ガードレール支柱の間隔')
assert.ok(worldSource.includes('getGuardrailPostDistances(ROUTE_LENGTH_METERS)'), 'ガードレール支柱配置がルート長に接続されていません')
assert.ok(worldSource.includes('frame.point.x + frame.normal.x * offset * side'), 'ガードレール支柱が道路線形へ追従していません')

const centerlineSteps = ROAD_CENTERLINE_POINTS.slice(1).map((point, index) => point.distanceMeters - ROAD_CENTERLINE_POINTS[index].distanceMeters)
assert.ok(centerlineSteps.every((step) => step > 0 && step <= 10.001), '道路中心線の間隔が正しくありません')
for (let distanceMeters = 0; distanceMeters <= Math.floor(ROUTE_LENGTH_METERS / 10) * 10; distanceMeters += 10) {
  assert.ok(ROAD_CENTERLINE_POINTS.some((point) => point.distanceMeters === distanceMeters), `10m基準点 ${distanceMeters}m がありません`)
}

for (const point of ROAD_CENTERLINE_POINTS) {
  assertNear(getRouteDistance(point.x, point.z), point.distanceMeters, 0.01, `中心線 ${point.distanceMeters}m`)
}

let testedLaneOffsets = 0
let maximumLaneDistanceError = 0
const mapPositions = ROAD_CENTERLINE_POINTS.map((point) => getRouteMapPosition(point.x, point.z))
for (const [index, position] of mapPositions.entries()) {
  assert.ok(position.x >= 12 - 1e-6 && position.x <= ROUTE_MAP_VIEW_WIDTH - 12 + 1e-6, `ミニマップX範囲 ${index}`)
  assert.ok(position.y >= 12 - 1e-6 && position.y <= ROUTE_MAP_VIEW_HEIGHT - 12 + 1e-6, `ミニマップY範囲 ${index}`)
  if (index > 0) {
    const previous = mapPositions[index - 1]
    assert.ok(Math.hypot(position.x - previous.x, position.y - previous.y) > 0, `ミニマップ経路の連続点 ${index}`)
  }
}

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
    const projectedDistance = getRouteDistance(x, z)
    maximumLaneDistanceError = Math.max(maximumLaneDistanceError, Math.abs(projectedDistance - point.distanceMeters))
    assertNear(projectedDistance, point.distanceMeters, 8, `道路端の位置 ${point.distanceMeters}m / side ${side}`)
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
  [PREVIOUS_ROUTE_START_OFFSET_METERS - 0.01, '通称未確認'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS, 'アンデス直線'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 199.99, 'アンデス直線'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 200, 'S字'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 399.99, 'S字'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 400, '小おでん'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 500, 'おでん屋コーナー'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 700, 'Z2コーナー'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 900, 'ヘアピン'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 1100, '通称未確認'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 1399.99, '通称未確認'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 1400, '通称未確認'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 2000, '料金所跡最終コーナー'],
  [PREVIOUS_ROUTE_START_OFFSET_METERS + 2301, '通称未確認'],
]

for (const [distanceMeters, nickname] of nicknameCases) {
  const point = getPointAtDistance(distanceMeters)
  assert.equal(getRouteProgress(point.x, point.z).nickname, nickname, `通称境界 ${distanceMeters}m`)
}

const endpoint = getPointAtDistance(ROUTE_LENGTH_METERS)
const endpointProgress = getRouteProgress(endpoint.x, endpoint.z)
assertNear(endpointProgress.distanceMeters, ROUTE_LENGTH_METERS, 0.01, '終点での現在距離')
assert.equal(endpointProgress.kilometerPostMeters, Math.round(ROUTE_LENGTH_METERS / 100) * 100, '終点の距離標表示')
const startMapPosition = getRouteMapPosition(ROUTE_POINTS[0].x, ROUTE_POINTS[0].z)
const endMapPosition = getRouteMapPosition(ROUTE_POINTS.at(-1).x, ROUTE_POINTS.at(-1).z)
assert.ok(Math.hypot(endMapPosition.x - startMapPosition.x, endMapPosition.y - startMapPosition.y) > 20, '起点と終点のミニマップ位置')
assert.ok(minimapSource.includes('calculatePosition={(_element, _camera, size) => [size.width / 2, size.height / 2]}'), 'ミニマップが画面中央基準で固定されていません')
assert.ok(minimapSource.includes('zIndexRange={[2147483647, 2147483647]}'), 'ミニマップの前面表示が十分な優先度ではありません')
assert.ok(minimapSource.includes("style={{ pointerEvents: 'none' }}"), 'ミニマップの全画面HTMLラッパーがタッチ入力を遮ります')
assert.ok(minimapSource.includes("top: 'max(64px, calc(env(safe-area-inset-top) + 52px))'"), 'ミニマップが画面右上の操作ボタンと重なります')

console.log(`位置・表示検証成功: 中心線・ミニマップ${ROAD_CENTERLINE_POINTS.length}点 / 距離アンカー${ROUTE_POINTS.length}点 / 距離標${kilometerPostDistances.length}本・100m間隔 / ガードレール支柱${guardrailPostDistances.length}地点・4m間隔 / 道路端オフセット${testedLaneOffsets}方向（最大距離差${maximumLaneDistanceError.toFixed(2)}m） / 通称境界${nicknameCases.length}点 / 始点・終点 / 画面固定 / 前面表示`)
