import assert from 'node:assert/strict'
import fs from 'node:fs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceDirectory = path.join(repositoryRoot, 'nihondaira-world', 'src')
const minimapSource = fs.readFileSync(path.join(sourceDirectory, 'components', 'RouteMinimap.tsx'), 'utf8')
const worldSource = ['World.tsx', 'guardrailGeometry.ts', 'terrainGeometry.ts']
  .map(file => fs.readFileSync(path.join(sourceDirectory, file), 'utf8')).join('\n')
const roadGeometrySource = fs.readFileSync(path.join(sourceDirectory, 'roadGeometry.ts'), 'utf8')
const entry = `
  export { HISTORIC_TOLL_SITES } from './route.ts'
  export { getHorizontalMovementSpeedMetersPerSecond, getRouteDistance, getRouteProgress, getSpatialMovementSample, getViewHeightFromRouteStart, getEstimatedRoadElevationMeters, createSpatialMovementTracker } from './routeProgress.ts'
  export { getRouteMapPosition, ROUTE_MAP_VIEW_HEIGHT, ROUTE_MAP_VIEW_WIDTH } from './routeMap.ts'
  export { getGuardrailPostDistances, getGuardrailOffsetFromCenterline, GUARDRAIL_BEAM_PROFILE, GUARDRAIL_BEAM_SAMPLE_SPACING_METERS, GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, GUARDRAIL_GEOMETRY, GUARDRAIL_POST_SPACING_METERS, GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, hasGuardrailAt, hasGuardrailCollisionAt, hasVirtualGuardrailAt, OBSERVED_ADDITIONAL_WHITE_DASHED_CENTERLINES, OBSERVED_DRAINAGE_CHANNEL, OBSERVED_GUARDRAIL_GAP, OBSERVED_GUARDRAIL_GAPS, OBSERVED_LOW_RETAINING_WALLS, OBSERVED_PAVEMENT_CHEVRONS, OBSERVED_PAVEMENT_NUMBER_MARKINGS, OBSERVED_PAVEMENT_WARNING_STRIPES, OBSERVED_ROADSIDE_CAUTION_SIGNS, OBSERVED_ROADSIDE_DOUBLE_BEND_WARNING_SIGN, OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS, OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP, OBSERVED_SHARP_CURVE_HATCHING, OBSERVED_SHARP_CURVE_SIGN, OBSERVED_WHITE_DASHED_CENTERLINE, OBSERVED_YELLOW_PAVEMENT_STRIPES } from './roadFixtures.ts'
  export { COURSE_END_DISTANCE_METERS, COURSE_START_COORDINATES, COURSE_START_DISTANCE_METERS, HISTORIC_PEDESTRIAN_BRIDGE, PREVIOUS_ROUTE_START_OFFSET_METERS, ROAD_CENTERLINE_POINTS, ROUTE_LENGTH_METERS, ROUTE_POINTS, SPAWN_DISTANCE_METERS, TUNNEL } from './route.ts'
  export { ROAD_RENDER_POINTS, ROAD_RENDER_SAMPLE_SPACING_METERS, createRoadRenderPoints, smoothRoadHorizontalAlignment, smoothSummitTurn, getRoadRenderPointAtDistance, getRoadRenderSlice, getRouteMiterNormal, getRoadCorridorNormal, getRouteNormal } from './roadGeometry.ts'
  export { getRoadSurfaceWidthAtDistance, ROAD_SHOULDER_WIDTH_PER_SIDE_METERS, WORLD_CONFIG } from './constants.ts'
  export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex.ts'
  export { getSummitParkingLayout, isInsideSummitParkingFootprint } from './summitFacilities.ts'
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
const { HISTORIC_TOLL_SITES } = await import(moduleUrl)
const { createRoadRenderPoints, smoothRoadHorizontalAlignment, smoothSummitTurn } = await import(moduleUrl)
const { getSpatialMovementSample, getViewHeightFromRouteStart, getEstimatedRoadElevationMeters, createSpatialMovementTracker } = await import(moduleUrl)
const { getHorizontalMovementSpeedMetersPerSecond, getRouteDistance, getRouteMapPosition, getRouteProgress, getGuardrailPostDistances, getGuardrailOffsetFromCenterline, GUARDRAIL_BEAM_PROFILE, GUARDRAIL_BEAM_SAMPLE_SPACING_METERS, GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, GUARDRAIL_GEOMETRY, GUARDRAIL_POST_SPACING_METERS, GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, hasGuardrailAt, hasGuardrailCollisionAt, hasVirtualGuardrailAt, OBSERVED_ADDITIONAL_WHITE_DASHED_CENTERLINES, OBSERVED_DRAINAGE_CHANNEL, OBSERVED_GUARDRAIL_GAP, OBSERVED_GUARDRAIL_GAPS, OBSERVED_LOW_RETAINING_WALLS, OBSERVED_PAVEMENT_CHEVRONS, OBSERVED_PAVEMENT_NUMBER_MARKINGS, OBSERVED_PAVEMENT_WARNING_STRIPES, OBSERVED_ROADSIDE_CAUTION_SIGNS, OBSERVED_ROADSIDE_DOUBLE_BEND_WARNING_SIGN, OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS, OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP, OBSERVED_SHARP_CURVE_HATCHING, OBSERVED_SHARP_CURVE_SIGN, OBSERVED_WHITE_DASHED_CENTERLINE, OBSERVED_YELLOW_PAVEMENT_STRIPES, COURSE_END_DISTANCE_METERS, COURSE_START_COORDINATES, COURSE_START_DISTANCE_METERS, HISTORIC_PEDESTRIAN_BRIDGE, PREVIOUS_ROUTE_START_OFFSET_METERS, ROAD_CENTERLINE_POINTS, ROAD_RENDER_POINTS, ROAD_RENDER_SAMPLE_SPACING_METERS, ROUTE_LENGTH_METERS, ROUTE_MAP_VIEW_HEIGHT, ROUTE_MAP_VIEW_WIDTH, ROUTE_POINTS, SPAWN_DISTANCE_METERS, TUNNEL, WORLD_CONFIG, createRouteSegmentIndex, getNearestRouteProjection, getRoadRenderPointAtDistance, getRoadRenderSlice, getRoadSurfaceWidthAtDistance, getRouteMiterNormal, getRoadCorridorNormal, getRouteNormal, getSummitParkingLayout, isInsideSummitParkingFootprint, ROAD_SHOULDER_WIDTH_PER_SIDE_METERS } = await import(moduleUrl)

const assertNear = (actual, expected, tolerance, message) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: expected ${expected}, got ${actual}`)
}

assertNear(getHorizontalMovementSpeedMetersPerSecond(0, 0, 1, 0, 0.2), 5, 1e-9, '水平移動速度')
assert.equal(getHorizontalMovementSpeedMetersPerSecond(0, 0, 1, 0, 0), 0, 'ゼロフレーム時間の速度')
assert.equal(getHorizontalMovementSpeedMetersPerSecond(0, 0, 0.02, 0, 0.1), 0, '静止時の位置揺れ')
assert.equal(getHorizontalMovementSpeedMetersPerSecond(0, 0, 100, 0, 0.1), 0, 'テレポート速度の抑制')
assert.equal(getHorizontalMovementSpeedMetersPerSecond(0, 0, Number.NaN, 0, 0.1), 0, '不正な位置値の速度')
const origin = { x: 0, y: 0, z: 0 }
assert.deepEqual(getSpatialMovementSample(origin, { x: 0, y: 1, z: 0 }, 0.2), { speed: 5, discontinuity: false })
assert.deepEqual(getSpatialMovementSample(origin, { x: 3, y: 4, z: 0 }, 0.5), { speed: 10, discontinuity: false })
assert.deepEqual(getSpatialMovementSample(origin, { x: 0, y: 0.01, z: 0 }, 0.1), { speed: 0, discontinuity: false })
for (const [point, delta] of [[{ x: 0, y: 100, z: 0 }, 0.1], [{ x: NaN, y: 0, z: 0 }, 0.1], [origin, 0], [origin, 4]])
  assert.deepEqual(getSpatialMovementSample(origin, point, delta), { speed: 0, discontinuity: true })
assert.equal(getViewHeightFromRouteStart(135.5, 120), 15.5)
assert.equal(getViewHeightFromRouteStart(110, 120), -10)
assert.equal(getEstimatedRoadElevationMeters(0), 73.09)
assert.ok(Math.abs(getEstimatedRoadElevationMeters(207.70) - 280.79) < 1e-9)
assert.ok(minimapSource.includes('道路標高（推定）') && minimapSource.includes('getEstimatedRoadElevationMeters'))
assert.ok(minimapSource.includes('viewHeightRef') && minimapSource.includes('getViewHeightFromRouteStart'))
const tracker = createSpatialMovementTracker()
for (let i = 0; i < 60; i++) assert.equal(tracker.update({ x: 0, y: i % 2 ? 0.12 : 0, z: 0 }, 1 / 60, true), 0)
tracker.reset()
let speed = 0
for (let i = 0; i < 120; i++) speed = tracker.update({ x: 0, y: i * 5 / 60, z: 0 }, 1 / 60, false)
assert.ok(speed > 4.5 && speed < 5.5, '鉛直移動速度')
for (let i = 0; i < 120; i++) speed = tracker.update({ x: 0, y: 119 * 5 / 60, z: 0 }, 1 / 60, true)
assert.ok(speed < 0.05, '停止後の速度')
tracker.reset()
assert.equal(tracker.update(origin, 0.1, true), 0)
assert.equal(tracker.update({ x: 1000, y: 0, z: 0 }, 0.4, true), 0)

const forestCandidateStations = ROAD_RENDER_POINTS.filter(({ distanceMeters }) => distanceMeters % WORLD_CONFIG.forestSpacingMeters === 0).length
assert.equal(WORLD_CONFIG.forestSpacingMeters, 8, '樹木配置候補間隔')
assert.equal(forestCandidateStations, 874, '全線の植生配置候補地点')
assert.ok(ROAD_CENTERLINE_POINTS.length > 1000, '道路中心線にOSMの道路形状が追加されていません')
const renderSteps = ROAD_RENDER_POINTS.slice(1).map((point, index) => point.distanceMeters - ROAD_RENDER_POINTS[index].distanceMeters)
assert.equal(ROAD_RENDER_SAMPLE_SPACING_METERS, 0.1, '道路メッシュの描画サンプル間隔')
assert.ok(ROAD_RENDER_POINTS.length >= Math.floor(ROUTE_LENGTH_METERS / ROAD_RENDER_SAMPLE_SPACING_METERS), '描画道路の0.1m間隔サンプルが不足しています')
assert.ok(renderSteps.every((step) => step > 0 && step <= ROAD_RENDER_SAMPLE_SPACING_METERS + 1e-7), '描画道路の最大間隔が0.1mを超えています')
const maximumTurnAngle = (points, fromDistanceMeters = -Infinity, toDistanceMeters = Infinity) => points.slice(1, -1).reduce((maximum, point, index) => {
  if (point.distanceMeters < fromDistanceMeters || point.distanceMeters > toDistanceMeters) return maximum
  const previous = points[index]
  const next = points[index + 2]
  const incoming = [point.x - previous.x, point.z - previous.z]
  const outgoing = [next.x - point.x, next.z - point.z]
  const denominator = Math.hypot(...incoming) * Math.hypot(...outgoing) || 1
  const cosine = Math.max(-1, Math.min(1, (incoming[0] * outgoing[0] + incoming[1] * outgoing[1]) / denominator))
  return Math.max(maximum, Math.acos(cosine))
}, 0)
const rawMaximumTurn = maximumTurnAngle(ROAD_CENTERLINE_POINTS)
const renderMaximumTurn = maximumTurnAngle(ROAD_RENDER_POINTS)
assert.ok(renderMaximumTurn < rawMaximumTurn, '道路形状の平滑化で角度変化が減っていません')
const rawPlayableCourseMaximumTurn = maximumTurnAngle(ROAD_CENTERLINE_POINTS, COURSE_START_DISTANCE_METERS, COURSE_END_DISTANCE_METERS)
const renderPlayableCourseMaximumTurn = maximumTurnAngle(ROAD_RENDER_POINTS, COURSE_START_DISTANCE_METERS, COURSE_END_DISTANCE_METERS)
assert.ok(renderPlayableCourseMaximumTurn < rawPlayableCourseMaximumTurn, 'プレイコースの描画細分化で角度変化が減っていません')
let rawSegmentIndex = 0
let maximumSmoothingDeviation = 0
// 画像による横移動を除いた平滑化と元の中心線を比較する。
const uncorrectedPoints = createRoadRenderPoints(ROAD_CENTERLINE_POINTS.map(point => ({ ...point })))
for (const point of uncorrectedPoints) {
  while (rawSegmentIndex < ROAD_CENTERLINE_POINTS.length - 2 && ROAD_CENTERLINE_POINTS[rawSegmentIndex + 1].distanceMeters < point.distanceMeters) rawSegmentIndex += 1
  const start = ROAD_CENTERLINE_POINTS[rawSegmentIndex]
  const end = ROAD_CENTERLINE_POINTS[rawSegmentIndex + 1]
  const fraction = (point.distanceMeters - start.distanceMeters) / (end.distanceMeters - start.distanceMeters)
  maximumSmoothingDeviation = Math.max(maximumSmoothingDeviation, Math.hypot(
    point.x - (start.x + (end.x - start.x) * fraction),
    point.z - (start.z + (end.z - start.z) * fraction),
  ))
}
assert.ok(maximumSmoothingDeviation < 0.5, `元の道路中心線からの平滑化偏差が大きすぎます: ${maximumSmoothingDeviation.toFixed(3)}m`)
const rawHorizontalLength = ROAD_CENTERLINE_POINTS.slice(1).reduce((length, point, index) =>
  length + Math.hypot(point.x - ROAD_CENTERLINE_POINTS[index].x, point.z - ROAD_CENTERLINE_POINTS[index].z), 0)
const renderHorizontalLength = ROAD_RENDER_POINTS.slice(1).reduce((length, point, index) =>
  length + Math.hypot(point.x - ROAD_RENDER_POINTS[index].x, point.z - ROAD_RENDER_POINTS[index].z), 0)
const uncorrectedHorizontalLength = uncorrectedPoints.slice(1).reduce((length, point, index) =>
  length + Math.hypot(point.x - uncorrectedPoints[index].x, point.z - uncorrectedPoints[index].z), 0)
assert.ok(Math.abs(uncorrectedHorizontalLength - rawHorizontalLength) < 2, '平滑化後の実長が原線から2m以上変化しています')
const baseSmoothed = smoothRoadHorizontalAlignment(uncorrectedPoints)
const lengthOf = points => points.slice(1).reduce((length, point, index) =>
  length + Math.hypot(point.x - points[index].x, point.z - points[index].z), 0)
const baseSmoothedLength = lengthOf(baseSmoothed)
assert.ok(Math.abs(baseSmoothedLength - uncorrectedHorizontalLength) < 10,
  '角の平滑化による水平長の変化が10m以上あります')
const smoothedUncorrected = smoothSummitTurn(baseSmoothed)
const smoothedUncorrectedLength = smoothedUncorrected.slice(1).reduce((length, point, index) =>
  length + Math.hypot(point.x - smoothedUncorrected[index].x, point.z - smoothedUncorrected[index].z), 0)
assert.ok(Math.abs(smoothedUncorrectedLength - baseSmoothedLength) < 4,
  '山頂の折返し補正による水平長の変化が4m以上あります')
assert.ok(Math.abs(renderHorizontalLength - smoothedUncorrectedLength) < 2,
  '画像補正による実長変化 ' + Math.abs(renderHorizontalLength - smoothedUncorrectedLength).toFixed(3) + 'm')
assert.equal(COURSE_START_COORDINATES.latitude, 34.9686995, 'Issue #28の開始緯度')
assert.equal(COURSE_START_COORDINATES.longitude, 138.4480653, 'Issue #28の開始経度')
assert.equal(COURSE_START_DISTANCE_METERS, 2283.018, '指定地点を暫定中心線へ投影したコース起点')
assert.equal(SPAWN_DISTANCE_METERS, COURSE_START_DISTANCE_METERS + 5, 'コース起点から5m先のスポーン')
assert.equal(COURSE_END_DISTANCE_METERS, ROUTE_LENGTH_METERS, '山頂駐車場入口の暫定終点')
assert.ok(HISTORIC_TOLL_SITES.some(site => site.distanceMeters === 4569.858 && site.distanceMeters < COURSE_END_DISTANCE_METERS),
  '旧料金所跡はコース途中の参考地点です')
assert.equal(ROAD_RENDER_POINTS.find((point) => point.distanceMeters === COURSE_START_DISTANCE_METERS)?.distanceMeters, COURSE_START_DISTANCE_METERS, 'コース起点が描画点に含まれていません')
assert.equal(ROAD_RENDER_POINTS.find((point) => point.distanceMeters === COURSE_END_DISTANCE_METERS)?.distanceMeters, COURSE_END_DISTANCE_METERS, 'コース終点が描画点に含まれていません')
assert.equal(ROAD_RENDER_POINTS.find((point) => point.distanceMeters === HISTORIC_PEDESTRIAN_BRIDGE.distanceMeters)?.distanceMeters, HISTORIC_PEDESTRIAN_BRIDGE.distanceMeters, '歩道橋位置が描画点に含まれていません')
assert.ok(getRoadRenderSlice(COURSE_START_DISTANCE_METERS, COURSE_END_DISTANCE_METERS).length >= Math.floor(COURSE_END_DISTANCE_METERS - COURSE_START_DISTANCE_METERS) + 2, 'ミニマップのコース範囲')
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
assert.ok(worldSource.includes('<KilometerPosts points={ROAD_RENDER_POINTS} anchors={ROUTE_POINTS} />'), 'ワールドへ距離標が配置されていません')
const guardrailPostDistances = getGuardrailPostDistances(ROUTE_LENGTH_METERS)
assert.equal(GUARDRAIL_POST_SPACING_METERS, 4, 'ガードレール支柱の基準間隔')
assert.equal(GUARDRAIL_BEAM_SAMPLE_SPACING_METERS, 1, 'ガードレールビームの曲線サンプル間隔')
assert.equal(GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, 2, 'ガードレールコライダーの曲線サンプル間隔')
assert.equal(GUARDRAIL_GEOMETRY.beamHeightMeters, 0.35, 'ガードレール2山ビームの高さ')
assert.equal(GUARDRAIL_GEOMETRY.beamCorrugationDepthMeters, 0.05, 'ガードレールビームの波形深さ')
assert.equal(GUARDRAIL_GEOMETRY.beamThicknessMeters, 0.0023, 'ガードレールビームの板厚')
assert.equal(GUARDRAIL_GEOMETRY.beamCenterHeightMeters, 0.525, 'ガードレールビームの設置高')
assert.equal(GUARDRAIL_GEOMETRY.postDiameterMeters, 0.1143, 'ガードレール支柱径')
assert.equal(GUARDRAIL_GEOMETRY.postHeightMeters, 0.7, 'ガードレール支柱の地上高')
assert.equal(GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, 0.35, '実ガードレールの道路端からの標準余裕')
assert.equal(VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, 2, '仮想ガードレールの道路端からの余裕')
assert.equal(getGuardrailOffsetFromCenterline(6, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS), 5, '6m道路で仮想柵を道路端から2m外へ置く')
assert.equal(getGuardrailOffsetFromCenterline(6, GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS), 3.35, '6m道路で実柵の位置を維持する')
assert.equal(ROAD_SHOULDER_WIDTH_PER_SIDE_METERS, 0.5, '暫定路肩幅の片側配分')
assert.equal(getRoadSurfaceWidthAtDistance(0), 7, '最初の代表断面から推定した表面幅')
assert.equal(getGuardrailOffsetFromCenterline(getRoadSurfaceWidthAtDistance(0), VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS), 5.5, '路肩外端から2m離した仮想柵位置')
let maximumVirtualGuardrailClearanceError = 0
let virtualGuardrailClearanceSamples = 0
for (let index = 0; index < ROAD_RENDER_POINTS.length; index += 1) {
  const point = ROAD_RENDER_POINTS[index]
  const normal = getRoadCorridorNormal(ROAD_RENDER_POINTS, index)
  const roadEdgeOffset = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
  const virtualRailOffset = getGuardrailOffsetFromCenterline(
    getRoadSurfaceWidthAtDistance(point.distanceMeters),
    VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS,
  )
  for (const side of [-1, 1]) {
    if (!hasVirtualGuardrailAt(point.distanceMeters, side)) continue
    const edgeX = point.x + normal.x * roadEdgeOffset * side
    const edgeZ = point.z + normal.z * roadEdgeOffset * side
    const railX = point.x + normal.x * virtualRailOffset * side
    const railZ = point.z + normal.z * virtualRailOffset * side
    maximumVirtualGuardrailClearanceError = Math.max(maximumVirtualGuardrailClearanceError,
      Math.abs(Math.hypot(railX - edgeX, railZ - edgeZ) - VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS))
    virtualGuardrailClearanceSamples++
  }
}
assert.ok(virtualGuardrailClearanceSamples > 0, '仮想ガードレールの道路端余裕検証点がありません')
assert.ok(maximumVirtualGuardrailClearanceError <= 0.001, `全線の仮想ガードレール道路端余裕が2mではありません: 最大誤差 ${maximumVirtualGuardrailClearanceError}m`)
assert.equal(OBSERVED_DRAINAGE_CHANNEL.fromDistanceMeters, 3160, '擁壁沿い側溝の暫定開始距離')
assert.equal(OBSERVED_DRAINAGE_CHANNEL.toDistanceMeters, 3250, '擁壁沿い側溝の暫定終了距離')
assert.equal(OBSERVED_DRAINAGE_CHANNEL.side, -1, '擁壁沿い側溝の配置側')
assert.equal(OBSERVED_DRAINAGE_CHANNEL.widthMeters, 0.3, '画像からの概算側溝幅')
assert.equal(OBSERVED_DRAINAGE_CHANNEL.depthMeters, 0.12, '画像からの概算側溝深さ')
assert.deepEqual(OBSERVED_LOW_RETAINING_WALLS.map(({ fromDistanceMeters, toDistanceMeters, side, courseCount, courseHeightMeters, blockSpacingMeters, blockLengthMeters, centerOffsetFromRoadEdgeMeters }) => ({ fromDistanceMeters, toDistanceMeters, side, courseCount, courseHeightMeters, blockSpacingMeters, blockLengthMeters, centerOffsetFromRoadEdgeMeters })), [
  { fromDistanceMeters: 3770, toDistanceMeters: 3784, side: -1, courseCount: 2, courseHeightMeters: 0.22, blockSpacingMeters: 1.5, blockLengthMeters: 1.35, centerOffsetFromRoadEdgeMeters: 0.55 },
  { fromDistanceMeters: 4044, toDistanceMeters: 4056, side: -1, courseCount: 2, courseHeightMeters: 0.2, blockSpacingMeters: 1.5, blockLengthMeters: 1.35, centerOffsetFromRoadEdgeMeters: 0.8 },
  { fromDistanceMeters: 4190, toDistanceMeters: 4240, side: 1, courseCount: 3, courseHeightMeters: 0.24, blockSpacingMeters: 1.5, blockLengthMeters: 1.48, centerOffsetFromRoadEdgeMeters: 0.36 },
], '3.78km・4.05km・4.21km付近の低い擁壁近似')
const retainingWallRouteIndex = createRouteSegmentIndex(ROAD_RENDER_POINTS)
let lowRetainingWallBlockCount = 0
let lowRetainingWallColliderCount = 0
let minimumLowRetainingWallRoadClearanceMeters = Number.POSITIVE_INFINITY
for (const wall of OBSERVED_LOW_RETAINING_WALLS) {
  assert.ok(wall.fromDistanceMeters >= 0 && wall.toDistanceMeters <= ROUTE_LENGTH_METERS && wall.toDistanceMeters > wall.fromDistanceMeters, '低い擁壁の駅程範囲')
  assert.ok(Math.abs(wall.side) === 1 && wall.centerOffsetFromRoadEdgeMeters > 0.22, '低い擁壁の道路端離隔と側')
  assert.ok(wall.blockLengthMeters <= wall.blockSpacingMeters, '低い擁壁ブロック間隔に重複がありません')
  for (let course = 0; course < wall.courseCount; course += 1) {
    const staggerOffset = course % 2 === 0 ? 0 : wall.blockSpacingMeters / 2
    for (let distanceMeters = wall.fromDistanceMeters + staggerOffset; distanceMeters <= wall.toDistanceMeters; distanceMeters += wall.blockSpacingMeters) {
      const point = getRoadRenderPointAtDistance(distanceMeters, ROAD_RENDER_POINTS)
      const lateralOffset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + wall.centerOffsetFromRoadEdgeMeters
      const x = point.x - Math.cos(point.heading) * lateralOffset * wall.side
      const z = point.z + Math.sin(point.heading) * lateralOffset * wall.side
      const nearest = getNearestRouteProjection(x, z, ROAD_RENDER_POINTS, retainingWallRouteIndex)
      const clearance = nearest.nearestDistance - getRoadSurfaceWidthAtDistance(nearest.nearestDistanceMeters) / 2 - 0.22
      minimumLowRetainingWallRoadClearanceMeters = Math.min(minimumLowRetainingWallRoadClearanceMeters, clearance)
      lowRetainingWallBlockCount += 1
    }
  }
  lowRetainingWallColliderCount += Math.max(0, Math.ceil((wall.toDistanceMeters - (wall.fromDistanceMeters + wall.blockSpacingMeters / 2)) / wall.blockSpacingMeters))
}
assert.equal(lowRetainingWallBlockCount, 137, '擁壁ブロックの配置数')
assert.equal(lowRetainingWallColliderCount, 50, '擁壁衝突形状の配置数')
assert.ok(minimumLowRetainingWallRoadClearanceMeters > 0.1, `擁壁が道路表面に近すぎます: ${minimumLowRetainingWallRoadClearanceMeters.toFixed(3)}m`)
assert.equal(OBSERVED_GUARDRAIL_GAP.fromDistanceMeters, 2940, '3km付近の片側防護柵が見えない区間の開始')
assert.equal(OBSERVED_GUARDRAIL_GAP.toDistanceMeters, 3060, '3km付近の片側防護柵が見えない区間の終了')
assert.deepEqual(OBSERVED_GUARDRAIL_GAPS.slice(5, 10).map(({ fromDistanceMeters, toDistanceMeters, sides }) => ({ fromDistanceMeters, toDistanceMeters, sides })), [
  { fromDistanceMeters: 550, toDistanceMeters: 750, sides: [-1] },
  { fromDistanceMeters: 970, toDistanceMeters: 1030, sides: [1] },
  { fromDistanceMeters: 1280, toDistanceMeters: 1320, sides: [-1, 1] },
  { fromDistanceMeters: 1470, toDistanceMeters: 1530, sides: [-1] },
  { fromDistanceMeters: 1690, toDistanceMeters: 1710, sides: [-1, 1] },
], '0.6〜1.7km付近のStreet Viewから近似した柵欠落区間')
assert.deepEqual(OBSERVED_GUARDRAIL_GAPS.filter(({ fromDistanceMeters }) => fromDistanceMeters >= 1760 && fromDistanceMeters <= 2140).map(({ fromDistanceMeters, toDistanceMeters, sides }) => ({ fromDistanceMeters, toDistanceMeters, sides })), [
  { fromDistanceMeters: 1760, toDistanceMeters: 1840, sides: [-1, 1] },
  { fromDistanceMeters: 1910, toDistanceMeters: 2030, sides: [-1] },
  { fromDistanceMeters: 2040, toDistanceMeters: 2140, sides: [1] },
], '1.8〜2.1km付近のStreet Viewから近似した柵欠落区間')
assert.equal(hasGuardrailAt(1800, -1), false, '1.8km左側の金属柵を非表示')
assert.equal(hasGuardrailAt(1800, 1), false, '1.8km右側の金属柵を非表示')
assert.equal(hasGuardrailAt(2000, -1), false, '2.0km左側の金属柵を非表示')
assert.equal(hasGuardrailAt(2000, 1), true, '2.0km右側の金属柵を表示')
assert.equal(hasGuardrailAt(2100, -1), true, '2.1km左側の金属柵を表示')
assert.equal(hasGuardrailAt(2100, 1), false, '2.1km右側の金属柵を非表示')
assert.equal(hasVirtualGuardrailAt(2000, -1), true, '2.0km左側の実柵欠落部に仮想柵を維持')
assert.equal(hasVirtualGuardrailAt(2100, 1), true, '2.1km右側の実柵欠落部に仮想柵を維持')
assert.deepEqual(OBSERVED_WHITE_DASHED_CENTERLINE, {
  fromDistanceMeters: 1750,
  toDistanceMeters: 2297,
  dashLengthMeters: 4,
  gapLengthMeters: 6,
  widthMeters: 0.14,
  patternOffsetMeters: 3,
}, '1.8〜2.2km付近の白い破線中央線の概算')
assert.equal(OBSERVED_PAVEMENT_NUMBER_MARKINGS[0].distanceMeters, 2000, '2.0km付近の路面数字の駅程')
assert.equal(OBSERVED_PAVEMENT_NUMBER_MARKINGS[0].text, '40', '2.0km付近の路面数字')
assert.equal(OBSERVED_PAVEMENT_NUMBER_MARKINGS[3].distanceMeters, 4050, '4.05km付近の路面数字の駅程')
assert.equal(OBSERVED_PAVEMENT_NUMBER_MARKINGS[3].text, '40', '4.05km付近の路面数字')
assert.equal(OBSERVED_PAVEMENT_NUMBER_MARKINGS[3].color, '#eeeae2', '4.05km付近の白い路面数字')
assert.equal(OBSERVED_PAVEMENT_NUMBER_MARKINGS[4].distanceMeters, 4407.6, '4.4km付近の路面数字の駅程')
assert.equal(OBSERVED_PAVEMENT_NUMBER_MARKINGS[4].text, '40', '4.4km付近の路面数字')
assert.equal(OBSERVED_PAVEMENT_NUMBER_MARKINGS[5].distanceMeters, 6300, '6.3km付近の路面数字の駅程')
assert.deepEqual(OBSERVED_ADDITIONAL_WHITE_DASHED_CENTERLINES[0], { fromDistanceMeters: 5760, toDistanceMeters: 5970, dashLengthMeters: 4, gapLengthMeters: 6, widthMeters: 0.14 }, '5.8〜5.9kmの白い破線中央線')
assert.deepEqual(OBSERVED_GUARDRAIL_GAPS.find(({ fromDistanceMeters }) => fromDistanceMeters === 4240), { fromDistanceMeters: 4240, toDistanceMeters: 4990, sides: [1] }, '4.3〜4.9kmの右側柵欠落区間')
assert.equal(hasGuardrailAt(4300, -1), true, '4.3km左側の実柵を維持')
assert.equal(hasGuardrailAt(4300, 1), false, '4.3km右側の実柵を非表示')
assert.equal(hasVirtualGuardrailAt(4700, 1), true, '4.7km右側の実柵欠落部に仮想柵を維持')
assert.equal(hasGuardrailAt(4990, 1), false, '4.9km右側の実柵を非表示')
assert.equal(hasGuardrailAt(5000, 1), true, '5.0km地点で右側実柵へ復帰')
assert.equal(hasGuardrailAt(6000, -1), false, '6.0km付近の左側実柵を非表示')
assert.equal(hasGuardrailAt(6000, 1), false, '6.0km付近の右側実柵を非表示')
assert.equal(hasVirtualGuardrailAt(6000, -1), true, '6.0km付近の左側仮想柵を維持')
assert.equal(hasVirtualGuardrailAt(6000, 1), true, '6.0km付近の右側仮想柵を維持')
assert.equal(hasGuardrailAt(6100, -1), true, '6.1km付近の左側実柵を維持')
assert.equal(hasGuardrailAt(6100, 1), false, '6.1km付近の右側実柵を非表示')
assert.equal(hasVirtualGuardrailAt(6100, 1), true, '6.1km付近の右側仮想柵を維持')
assert.equal(hasGuardrailAt(6650, 1), false, '山頂交差部の植栽島側で実柵を非表示')
assert.equal(hasVirtualGuardrailAt(6650, 1), true, '山頂交差部の植栽島側で仮想柵を維持')
assert.equal(hasGuardrailAt(6640, 1), false, '山頂交差部の歩行者柵側で実柵を非表示')
assert.equal(hasVirtualGuardrailAt(6640, 1), true, '山頂交差部の歩行者柵側で仮想柵を維持')
assert.equal(hasGuardrailAt(6650, -1), false, '山頂交差部の舗装を横切る実柵を非表示')
assert.equal(hasVirtualGuardrailAt(6650, -1), true, '山頂交差部の反対側の仮想柵を舗装外周に維持')
assert.equal(hasGuardrailAt(6380, 1), false, '6.38kmの右側実柵欠落区間終端')
assert.equal(hasGuardrailAt(6400, 1), true, '6.4km分岐付近の右側実柵を復帰')
assert.equal(OBSERVED_ROADSIDE_CAUTION_SIGNS[1].distanceMeters, 4700, '4.7kmの急カーブ注意看板')
assert.deepEqual(OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP, { distanceMeters: 4700, side: -1, speedLimitKph: 40 }, '4.7kmの40標識と右カーブ警戒標識')
assert.deepEqual(OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS[0], { distanceMeters: 4400, side: -1, speedLimitKph: 40 }, '4.4kmの40標識')
assert.deepEqual(OBSERVED_ROADSIDE_DOUBLE_BEND_WARNING_SIGN, { distanceMeters: 6100, side: -1 }, '6.1kmの連続カーブ警戒標識')
assert.deepEqual(OBSERVED_PAVEMENT_WARNING_STRIPES.map(({ centerDistanceMeters, side }) => ({ centerDistanceMeters, side })), [{ centerDistanceMeters: 4700, side: -1 }, { centerDistanceMeters: 4900, side: 1 }], '4.7km・4.9kmの斜線状路面表示')
assert.deepEqual(OBSERVED_PAVEMENT_CHEVRONS.map(({ centerDistanceMeters, count, side }) => ({ centerDistanceMeters, count, side })), [{ centerDistanceMeters: 5900, count: 3, side: -1 }, { centerDistanceMeters: 5900, count: 3, side: 1 }, { centerDistanceMeters: 6200, count: 3, side: -1 }, { centerDistanceMeters: 6200, count: 3, side: 1 }], '5.9km・6.2kmの赤いV字路面表示')
assert.equal(OBSERVED_GUARDRAIL_GAPS[1].fromDistanceMeters, 4180, '4.2km付近の両側防護柵欠落区間の開始')
assert.equal(OBSERVED_GUARDRAIL_GAPS[1].toDistanceMeters, 4240, '4.2km付近の両側防護柵欠落区間の終了')
assert.deepEqual(OBSERVED_GUARDRAIL_GAPS[1].sides, [-1, 1], '4.2km付近は両側とも実柵表示なし')
assert.equal(OBSERVED_GUARDRAIL_GAPS[2].fromDistanceMeters, 5050, '5.1km付近の右側柵欠落の暫定開始')
assert.equal(OBSERVED_GUARDRAIL_GAPS[2].toDistanceMeters, 5320, '5.3km付近の右側柵欠落の暫定終了')
assert.deepEqual(OBSERVED_GUARDRAIL_GAPS[2].sides, [1], '5.1〜5.3km付近の右側に実柵表示なし')
assert.equal(OBSERVED_GUARDRAIL_GAPS[3].fromDistanceMeters, 5250, '5.3km付近の左側柵欠落の暫定開始')
assert.equal(OBSERVED_GUARDRAIL_GAPS[3].toDistanceMeters, TUNNEL.fromMeters, 'トンネル手前の左側柵欠落終了')
assert.deepEqual(OBSERVED_GUARDRAIL_GAPS[3].sides, [-1], '5.3〜トンネル手前は左側の実柵表示なし')
assert.equal(OBSERVED_GUARDRAIL_GAPS[4].fromDistanceMeters, TUNNEL.fromMeters, 'トンネル内の金属柵非表示開始')
assert.equal(OBSERVED_GUARDRAIL_GAPS[4].toDistanceMeters, TUNNEL.toMeters, 'トンネル内の金属柵非表示終了')
assert.deepEqual(OBSERVED_GUARDRAIL_GAPS[4].sides, [-1, 1], 'トンネル内は両側とも金属柵なし')
assert.equal(OBSERVED_GUARDRAIL_GAPS[4].virtualCollider, false, 'トンネル内は仮想柵ではなく壁コライダーで保護')
assert.equal(hasGuardrailAt(3000, -1), false, 'Street Viewで見えない側の3km地点ガードレール')
assert.equal(hasGuardrailAt(3000, 1), true, 'Street Viewで見える側の3km地点ガードレール')
assert.equal(hasVirtualGuardrailAt(3000, -1), true, '実物の柵が見えない区間の仮想ガードレール')
assert.equal(hasGuardrailCollisionAt(3000, -1), true, '実物の柵が見えない区間の衝突防護')
assert.equal(hasVirtualGuardrailAt(3000, 1), false, '実物の柵がある側に仮想柵を重ねない')
for (let distanceMeters = OBSERVED_GUARDRAIL_GAP.fromDistanceMeters; distanceMeters <= OBSERVED_GUARDRAIL_GAP.toDistanceMeters; distanceMeters += GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS) {
  assert.equal(hasVirtualGuardrailAt(distanceMeters, OBSERVED_GUARDRAIL_GAP.side), true, `仮想ガードレールの連続範囲 ${distanceMeters}m`)
  assert.equal(hasGuardrailCollisionAt(distanceMeters, OBSERVED_GUARDRAIL_GAP.side), true, `コース逸脱防止の連続範囲 ${distanceMeters}m`)
}
assert.equal(hasVirtualGuardrailAt(2939, -1), false, '観察範囲外に仮想ガードレールを追加しない')
assert.equal(hasVirtualGuardrailAt(3061, -1), false, '観察範囲外に仮想ガードレールを追加しない')
assert.equal(hasGuardrailAt(2939, -1), true, '観察範囲手前のガードレール')
assert.equal(hasGuardrailAt(2940, -1), false, '観察範囲開始のガードレール')
assert.equal(hasGuardrailAt(3200, -1), false, '擁壁区間のガードレール')
assert.equal(hasGuardrailAt(3200, 1), true, '擁壁のない側のガードレール')
assert.equal(hasGuardrailAt(4214, 1), false, '旧歩道橋付近の擁壁側に柵が重なっています')
assert.equal(hasGuardrailAt(4214, -1), false, '反対側の実柵欠落区間')
assert.equal(hasVirtualGuardrailAt(4214, 1), true, '擁壁背面の仮想柵を維持')
assert.equal(hasGuardrailAt(3061, -1), true, '観察範囲後のガードレール')
for (const side of [-1, 1]) {
  assert.equal(hasGuardrailAt(4200, side), false, `4.2km地点で実物が見えない側の金属柵を表示しない ${side}`)
  assert.equal(hasVirtualGuardrailAt(4200, side), true, `4.2km地点で両側に仮想ガードレールを置く ${side}`)
  assert.equal(hasGuardrailCollisionAt(4200, side), true, `4.2km地点でコース逸脱防止を両側に維持 ${side}`)
  assert.equal(hasVirtualGuardrailAt(4179, side), false, `4.2km区間手前に仮想ガードレールを延長しない ${side}`)
}
assert.equal(hasVirtualGuardrailAt(4241, -1), false, '4.2km区間後の左側に仮想ガードレールを延長しない')
assert.equal(hasVirtualGuardrailAt(4241, 1), true, '4.3km区間の右側に仮想ガードレールを配置する')
for (const gap of OBSERVED_GUARDRAIL_GAPS.slice(2, 4)) {
  for (const side of gap.sides) {
    for (let distanceMeters = gap.fromDistanceMeters; distanceMeters <= gap.toDistanceMeters; distanceMeters += GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS) {
      assert.equal(hasVirtualGuardrailAt(distanceMeters, side), true, `5.1〜5.6kmの仮想柵連続範囲 ${distanceMeters}m side ${side}`)
      assert.equal(hasGuardrailCollisionAt(distanceMeters, side), true, `5.1〜5.6kmの逸脱防止連続範囲 ${distanceMeters}m side ${side}`)
    }
  }
}
for (const gap of OBSERVED_GUARDRAIL_GAPS.slice(5, 10)) {
  for (const side of gap.sides) {
    for (let distanceMeters = gap.fromDistanceMeters; distanceMeters <= gap.toDistanceMeters; distanceMeters += GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS) {
      assert.equal(hasGuardrailAt(distanceMeters, side), false, `0.6〜1.7kmの観察区間で金属柵を非表示 ${distanceMeters}m side ${side}`)
      assert.equal(hasVirtualGuardrailAt(distanceMeters, side), true, `0.6〜1.7kmの仮想柵を維持 ${distanceMeters}m side ${side}`)
      assert.equal(hasGuardrailCollisionAt(distanceMeters, side), true, `0.6〜1.7kmの逸脱防止を維持 ${distanceMeters}m side ${side}`)
    }
    assert.equal(hasVirtualGuardrailAt(gap.fromDistanceMeters - 1, side), false, `0.6〜1.7km観察区間手前に仮想柵を延長しない ${side}`)
    assert.equal(hasVirtualGuardrailAt(gap.toDistanceMeters + 1, side), false, `0.6〜1.7km観察区間後に仮想柵を延長しない ${side}`)
  }
}
assert.equal(hasGuardrailAt(600, -1), false, '0.6km付近の進行方向左側の金属柵を非表示')
assert.equal(hasGuardrailAt(600, 1), true, '0.6km付近の進行方向右側の金属柵を維持')
assert.equal(hasGuardrailAt(800, -1), true, '0.8km付近で両側の金属柵を維持')
assert.equal(hasGuardrailAt(800, 1), true, '0.8km付近で両側の金属柵を維持')
assert.equal(hasGuardrailAt(1000, 1), false, '1.0km付近の進行方向右側の金属柵を非表示')
assert.equal(hasGuardrailAt(1000, -1), true, '1.0km付近の進行方向左側の金属柵を維持')
assert.equal(hasGuardrailAt(1300, -1), false, '1.3km付近で進行方向左側の金属柵を非表示')
assert.equal(hasGuardrailAt(1300, 1), false, '1.3km付近で進行方向右側の金属柵を非表示')
assert.equal(hasGuardrailAt(1500, -1), false, '1.5km付近の進行方向左側の金属柵を非表示')
assert.equal(hasGuardrailAt(1500, 1), true, '1.5km付近の進行方向右側の金属柵を維持')
assert.equal(hasGuardrailAt(1700, -1), false, '1.7km付近の進行方向左側の金属柵を非表示')
assert.equal(hasGuardrailAt(1700, 1), false, '1.7km付近の進行方向右側の金属柵を非表示')
assert.equal(hasGuardrailAt(5049, 1), true, '5.1km仮想柵の開始前は実柵を維持')
assert.equal(hasVirtualGuardrailAt(5049, 1), false, '5.1km仮想柵を観察区間前へ延長しない')
assert.equal(hasGuardrailAt(5321, 1), true, '5.3km仮想柵の終了後は右側実柵を表示')
assert.equal(hasVirtualGuardrailAt(5321, 1), false, '5.3km右側仮想柵を観察区間後へ延長しない')
assert.equal(hasGuardrailAt(5100, -1), true, '5.1km左側の実柵を維持')
assert.equal(hasGuardrailAt(5100, 1), false, '5.1km右側の金属柵を非表示')
assert.equal(hasVirtualGuardrailAt(5100, 1), true, '5.1km右側の仮想柵を維持')
assert.equal(hasGuardrailAt(5300, -1), false, '5.3km左側の金属柵を非表示')
assert.equal(hasGuardrailAt(5300, 1), false, '5.3km右側の金属柵を非表示')
assert.equal(hasVirtualGuardrailAt(5300, -1), true, '5.3km左側の仮想柵を維持')
assert.equal(hasVirtualGuardrailAt(5300, 1), true, '5.3km右側の仮想柵を維持')
for (const distanceMeters of [5400, 5500, 5600]) {
  assert.equal(hasGuardrailAt(distanceMeters, -1), false, `${distanceMeters}mで壁側の金属柵を非表示`)
  assert.equal(hasGuardrailAt(distanceMeters, 1), true, `${distanceMeters}mで見える側の金属柵を表示`)
  assert.equal(hasVirtualGuardrailAt(distanceMeters, -1), true, `${distanceMeters}mで壁側の仮想柵を維持`)
  assert.equal(hasVirtualGuardrailAt(distanceMeters, 1), false, `${distanceMeters}mで実柵側に仮想柵を重ねない`)
}
assert.equal(hasGuardrailAt(TUNNEL.centerMeters, -1), false, 'トンネル内の金属柵を非表示')
assert.equal(hasGuardrailAt(TUNNEL.centerMeters, 1), false, 'トンネル内の金属柵を両側で非表示')
assert.equal(hasVirtualGuardrailAt(TUNNEL.centerMeters, -1), false, 'トンネル内に仮想柵を重ねない')
assert.equal(hasGuardrailCollisionAt(TUNNEL.centerMeters, -1), false, 'トンネル内でガードレールコライダーを重ねない')
assert.equal(OBSERVED_YELLOW_PAVEMENT_STRIPES.centerDistanceMeters, 3010, '黄色い斜線表示の暫定駅程')
assert.equal(OBSERVED_YELLOW_PAVEMENT_STRIPES.count, 5, '黄色い斜線表示の暫定枚数')
assert.equal(OBSERVED_YELLOW_PAVEMENT_STRIPES.side, -1, '黄色い斜線表示の配置側')
assert.equal(OBSERVED_SHARP_CURVE_SIGN.distanceMeters, 2800, '急カーブ標識の暫定駅程')
assert.equal(OBSERVED_SHARP_CURVE_SIGN.side, -1, '急カーブ標識の配置側')
assert.equal(OBSERVED_SHARP_CURVE_HATCHING.centerDistanceMeters, 2800, '急カーブ斜線表示の中心駅程')
assert.equal(OBSERVED_SHARP_CURVE_HATCHING.count, 27, '急カーブ斜線表示の暫定枚数')
assert.equal(OBSERVED_SHARP_CURVE_HATCHING.side, -1, '急カーブ斜線表示の配置側')
assert.equal(GUARDRAIL_BEAM_PROFILE.length, 9, 'ガードレール波形断面の点数')
assertNear(Math.min(...GUARDRAIL_BEAM_PROFILE.map((point) => point.heightMeters)), -0.175, 1e-9, 'ガードレール断面下端')
assertNear(Math.max(...GUARDRAIL_BEAM_PROFILE.map((point) => point.heightMeters)), 0.175, 1e-9, 'ガードレール断面上端')
assertNear(Math.max(...GUARDRAIL_BEAM_PROFILE.map((point) => point.depthMeters)), 0.05, 1e-9, 'ガードレール断面最大波形')
assert.equal(guardrailPostDistances[0], 4, 'ガードレール最初の支柱位置')
assert.equal(guardrailPostDistances.length, Math.floor(ROUTE_LENGTH_METERS / GUARDRAIL_POST_SPACING_METERS), 'ガードレール支柱の総地点数')
assert.equal(guardrailPostDistances.at(-1), Math.floor(ROUTE_LENGTH_METERS / GUARDRAIL_POST_SPACING_METERS) * GUARDRAIL_POST_SPACING_METERS, 'ガードレール最後の支柱位置')
assert.ok(guardrailPostDistances.every((distance, index) => distance % GUARDRAIL_POST_SPACING_METERS === 0 && (index === 0 || distance - guardrailPostDistances[index - 1] === GUARDRAIL_POST_SPACING_METERS)), 'ガードレール支柱の間隔')
assert.ok(worldSource.includes('getGuardrailPostDistances(ROUTE_LENGTH_METERS)'), 'ガードレール支柱配置がルート長に接続されていません')
assert.ok(worldSource.includes('appendTerrainShoulderSurface(points, routeSegmentIndex') && worldSource.includes('createDrainageGeometry(vertices, channelIndices, channelUvs)'), 'Street Viewで確認した擁壁沿い側溝の近似形状がありません')
assert.ok(worldSource.includes('const getGuardrailCenter =') && worldSource.includes('getRoadCorridorNormal(points, pointIndex)') && roadGeometrySource.includes('export const getRoadCorridorNormal') && worldSource.includes('getGuardrailOffsetFromCenterline(getRoadSurfaceWidthAtDistance(point.distanceMeters), clearance)') && worldSource.includes('getPhysicalGuardrailClearance(point.distanceMeters, side)'), '路肩を含む道路端から柵位置を算出する共通計算がありません')
assert.ok(worldSource.includes('pointIndexByDistance.get(distanceMeters)'), '支柱位置の距離アンカー索引がありません')
assert.ok(worldSource.includes('getGuardrailCenter(points, pointIndex, side)'), '支柱がビームと共通のミター線形にありません')
assert.ok(worldSource.includes('GUARDRAIL_BEAM_PROFILE'), 'ビームの波形断面がありません')
assert.ok(worldSource.includes('GUARDRAIL_GEOMETRY.beamThicknessMeters'), 'ビームの板厚が反映されていません')
assert.ok(worldSource.includes('getGuardrailSampleIndices(points, side, GUARDRAIL_BEAM_SAMPLE_SPACING_METERS)') && worldSource.includes('getGuardrailSampleIndices(points, side, GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, hasGuardrailCollisionAt)'), '梁の高密度サンプルと仮想柵を含むコライダーの軽量サンプルが分離されていません')
assert.ok(worldSource.includes('hasVirtualGuardrailAt(distanceMeters, side)') && worldSource.includes('VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS') && worldSource.includes('OBSERVED_GUARDRAIL_GAPS') && worldSource.includes('gap.fromDistanceMeters') && worldSource.includes('gap.toDistanceMeters') && worldSource.includes('transitionSegments'), '仮想柵の道路端から2mの余裕または欠落区間端の接続がありません')
assert.ok(worldSource.includes('const createTunnelWallColliders') && worldSource.includes('TUNNEL_WALL_COLLIDER_SPACING_METERS = 2') && worldSource.includes('<RigidBody type="fixed" colliders={false} friction={0.85} restitution={0}>') && worldSource.includes('<CuboidCollider key={key} args={args} position={position} rotation={rotation} />'), 'トンネル内の壁側面に衝突境界がありません')

const centerlineSteps = ROAD_CENTERLINE_POINTS.slice(1).map((point, index) => point.distanceMeters - ROAD_CENTERLINE_POINTS[index].distanceMeters)
assert.ok(centerlineSteps.every((step) => step > 0 && step <= 10.001), '道路中心線の間隔が正しくありません')
for (let distanceMeters = 0; distanceMeters <= Math.floor(ROUTE_LENGTH_METERS / 10) * 10; distanceMeters += 10) {
  assert.ok(ROAD_CENTERLINE_POINTS.some((point) => point.distanceMeters === distanceMeters), `10m基準点 ${distanceMeters}m がありません`)
}

for (const point of ROAD_CENTERLINE_POINTS) {
  const rendered = getRoadRenderPointAtDistance(point.distanceMeters)
  assertNear(getRouteDistance(rendered.x, rendered.z), point.distanceMeters, 0.01, `描画中心線 ${point.distanceMeters}m`)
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
  const point = ROAD_CENTERLINE_POINTS[index]
  const center = getRoadRenderPointAtDistance(point.distanceMeters)
  const normal = getRoadCorridorNormal(ROAD_RENDER_POINTS,
    ROAD_RENDER_POINTS.findIndex(p => p.distanceMeters === point.distanceMeters))

  for (const side of [-1, 1]) {
    const x = center.x + normal.x * 4.6 * side
    const z = center.z + normal.z * 4.6 * side
    const projectedDistance = getRouteDistance(x, z)
    maximumLaneDistanceError = Math.max(maximumLaneDistanceError, Math.abs(projectedDistance - point.distanceMeters))
    assertNear(projectedDistance, point.distanceMeters, 8, `道路端の位置 ${point.distanceMeters}m / side ${side}`)
    testedLaneOffsets += 1
  }
}

const getPointAtDistance = (distanceMeters) => {
  return getRoadRenderPointAtDistance(distanceMeters)
}

for (const point of ROUTE_POINTS) {
  const center = getRoadRenderPointAtDistance(point.distanceMeters)
  const progress = getRouteProgress(center.x, center.z)
  assertNear(progress.distanceMeters, point.distanceMeters, 0.01, `距離アンカー ${point.distanceMeters}m`)
  assert.equal(progress.kilometerPostMeters, Math.round(point.distanceMeters / 100) * 100, `距離表示 ${point.distanceMeters}m`)
}

const nicknameProbeDistances = [
  0,
  PREVIOUS_ROUTE_START_OFFSET_METERS - 0.01,
  PREVIOUS_ROUTE_START_OFFSET_METERS,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 199.99,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 200,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 399.99,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 400,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 500,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 700,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 900,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 1100,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 1399.99,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 1400,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 2000,
  PREVIOUS_ROUTE_START_OFFSET_METERS + 2301,
]

for (const distanceMeters of nicknameProbeDistances) {
  const point = getPointAtDistance(distanceMeters)
  assert.equal(getRouteProgress(point.x, point.z).nickname, '通称未確認', `未確認通称を表示しない ${distanceMeters}m`)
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
assert.ok(minimapSource.includes('createSpatialMovementTracker') && minimapSource.includes('getLocalMovement') && minimapSource.includes('movementSpeedRef') && minimapSource.includes('m/s'), 'ミニマップ下の移動速度表示がありません')

console.log(`位置・表示検証成功: 原線${ROAD_CENTERLINE_POINTS.length}点 / 平滑描画線${ROAD_RENDER_POINTS.length}点・最大${Math.max(...renderSteps).toFixed(3)}m間隔 / 最大偏差${maximumSmoothingDeviation.toFixed(2)}m / 全線角度最大${(rawMaximumTurn * 180 / Math.PI).toFixed(1)}°→${(renderMaximumTurn * 180 / Math.PI).toFixed(1)}° / コース内角度最大${(rawPlayableCourseMaximumTurn * 180 / Math.PI).toFixed(1)}°→${(renderPlayableCourseMaximumTurn * 180 / Math.PI).toFixed(1)}° / 水平長変化${(renderHorizontalLength - rawHorizontalLength).toFixed(2)}m / コース${COURSE_START_DISTANCE_METERS}〜${COURSE_END_DISTANCE_METERS}m / 距離アンカー${ROUTE_POINTS.length}点 / 距離標${kilometerPostDistances.length}本・100m間隔 / 樹木候補${forestCandidateStations}地点・8m間隔 / 低い擁壁${OBSERVED_LOW_RETAINING_WALLS.length}区間・${lowRetainingWallBlockCount}ブロック・最小道路余裕${minimumLowRetainingWallRoadClearanceMeters.toFixed(2)}m / ガードレール支柱${guardrailPostDistances.length}地点・4m間隔 / 仮想ガードレール道路端余裕${virtualGuardrailClearanceSamples}検証点・最大誤差${maximumVirtualGuardrailClearanceError.toExponential(1)}m / 道路端オフセット${testedLaneOffsets}方向（最大距離差${maximumLaneDistanceError.toFixed(2)}m） / 未確認通称プローブ${nicknameProbeDistances.length}点 / 画面固定 / 前面表示`)
