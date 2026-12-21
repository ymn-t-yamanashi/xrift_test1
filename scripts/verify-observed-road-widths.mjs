import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './observedRoadWidths'; export * from './constants';
    export { ROAD_RENDER_POINTS, createRoadRenderPoints, smoothRoadHorizontalAlignment, getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry';
    export { ROAD_CENTERLINE_POINTS } from './route'; export * from './observedRoadCenters';
    export { getEstimatedRouteHeight } from './estimatedElevation';
    export { getGuardrailCenter } from './guardrailGeometry';
    export { GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS } from './roadFixtures'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const csv = await readFile(new URL('../docs/data/shizuoka-ortho-road-widths.csv', import.meta.url), 'utf8')
const rows = csv.trim().split('\n').slice(1).map(line => line.split(',').map(Number))
assert.equal(rows.length, 74)
let baselineError = 0, observedError = 0
for (const [station, negative, positive, score] of rows) {
  assert.ok(score >= 25 && Math.abs(negative - positive) <= 1.6)
  const span = negative + positive
  baselineError += (d.getCensusRoadWidthAtDistance(station) - 0.36 - span) ** 2
  observedError += (d.getRoadWidthAtDistance(station) - 0.36 - span) ** 2
}
assert.ok(observedError < baselineError * 0.35, '白線間隔への近似が改善していません')

// 元の線形を独立に補間し、画像の横断座標上で白線位置を比較する。
const originalRaw = d.createRoadRenderPoints(d.ROAD_CENTERLINE_POINTS.map(p => ({ ...p })))
const original = d.smoothRoadHorizontalAlignment(originalRaw)
const correctedRaw = d.createRoadRenderPoints(undefined, false)
let originalPositionError = 0, correctedPositionError = 0
const rawAt = station => {
  const points = d.ROAD_CENTERLINE_POINTS
  let i = 0
  while (i < points.length - 2 && points[i + 1].distanceMeters < station) i++
  const a = points[i], b = points[i + 1]
  const t = (station - a.distanceMeters) / (b.distanceMeters - a.distanceMeters)
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
}
for (const [station, negative, positive] of rows) {
  const a = rawAt(station - 0.5), b = rawAt(station + 0.5), origin = rawAt(station)
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const nx = -(b.z - a.z) / length, nz = (b.x - a.x) / length
  const error = points => {
    const center = d.getRoadRenderPointAtDistance(station, points)
    const normal = d.getRoadCorridorNormalAtDistance(points, station)
    const halfSpan = d.getRoadWidthAtDistance(station) / 2 - 0.18
    return [-1, 1].reduce((sum, side) => {
      const x = center.x + side * halfSpan * normal.x - origin.x
      const z = center.z + side * halfSpan * normal.z - origin.z
      return sum + (x * nx + z * nz - (side < 0 ? -negative : positive)) ** 2
    }, 0)
  }
  originalPositionError += error(original)
  correctedPositionError += error(d.ROAD_RENDER_POINTS)
}

// 生成に使用しなかった中間断面で、幅と両側の白線位置を照合する。
const holdout = (await readFile(new URL('../docs/data/shizuoka-ortho-road-edge-holdout.csv', import.meta.url), 'utf8'))
  .trim().split('\n').slice(1).map(line => line.split(',').map(Number))
let holdoutBefore = 0, holdoutAfter = 0, widthBefore = 0, widthAfter = 0, accepted = 0
for (const [station, negative, positive, score] of holdout) {
  if (score < 40) continue
  accepted++
  const a = rawAt(station - 0.5), b = rawAt(station + 0.5), origin = rawAt(station)
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const nx = -(b.z - a.z) / length, nz = (b.x - a.x) / length
  const positionError = (points, width) => {
    const center = d.getRoadRenderPointAtDistance(station, points)
    const normal = d.getRoadCorridorNormalAtDistance(points, station)
    return [-1, 1].reduce((sum, side) => {
      const x = center.x + side * (width / 2 - 0.18) * normal.x - origin.x
      const z = center.z + side * (width / 2 - 0.18) * normal.z - origin.z
      return sum + (x * nx + z * nz - (side < 0 ? -negative : positive)) ** 2
    }, 0)
  }
  const before = d.getCensusRoadWidthAtDistance(station), after = d.getRoadWidthAtDistance(station)
  widthBefore += (before - 0.36 - negative - positive) ** 2
  widthAfter += (after - 0.36 - negative - positive) ** 2
  holdoutBefore += positionError(original, before)
  holdoutAfter += positionError(d.ROAD_RENDER_POINTS, after)
}
assert.ok(accepted >= 15 && accepted < holdout.length)
assert.ok(widthAfter < widthBefore, '追加区間の未使用断面で幅が改善していません')
assert.ok(holdoutAfter < holdoutBefore, '追加区間の未使用断面で白線位置が改善していません')
console.log('追加区間の未使用断面 ' + accepted + '/' + holdout.length + ' / 幅RMSE '
  + Math.sqrt(widthBefore / accepted).toFixed(2) + '→' + Math.sqrt(widthAfter / accepted).toFixed(2)
  + 'm / 白線位置RMSE ' + Math.sqrt(holdoutBefore / (accepted * 2)).toFixed(2) + '→'
  + Math.sqrt(holdoutAfter / (accepted * 2)).toFixed(2) + 'm')
assert.ok(correctedPositionError < originalPositionError * 0.65, '白線位置の横方向誤差が十分に減っていません')
const sourceHeights = new Map(d.ROAD_CENTERLINE_POINTS.map(p => [p.distanceMeters, p.y]))
for (let i = 0; i < original.length; i++) {
  const a = originalRaw[i], b = correctedRaw[i]
  assert.equal(a.distanceMeters, b.distanceMeters)
  const offset = Math.abs(d.getObservedRoadCenterOffset(a.distanceMeters))
  assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - offset) < 1e-8, '水平補正量 ' + a.distanceMeters)
  assert.ok(Math.abs(b.y - (sourceHeights.get(b.distanceMeters) ?? d.getEstimatedRouteHeight(b.distanceMeters))) < 1e-8,
    '縦断標高が変化しています ' + b.distanceMeters)
}
for (const section of d.OBSERVED_ROAD_CENTER_OFFSETS) {
  for (const station of [section[0][0], section.at(-1)[0]]) {
    assert.equal(d.getObservedRoadCenterOffset(station), 0)
    assert.ok(Math.abs(d.getObservedRoadCenterOffset(station - 0.001)
      - d.getObservedRoadCenterOffset(station + 0.001)) < 0.00001)
  }
}

for (const section of d.OBSERVED_ROAD_LINE_SPANS) {
  for (const [station, span] of section) {
    const width = d.getRoadWidthAtDistance(station)
    assert.ok(Math.abs(width - (span === null ? d.getCensusRoadWidthAtDistance(station) : span + 0.36)) < 1e-8)
    assert.ok(Math.abs(d.getRoadWidthAtDistance(station - 0.00001)
      - d.getRoadWidthAtDistance(station + 0.00001)) < 0.0001, '幅の不連続 ' + station + 'm')
  }
  for (let s = section[0][0]; s <= section.at(-1)[0]; s += 0.1) {
    const width = d.getRoadWidthAtDistance(s)
    assert.ok(width >= 5.5 && width <= 9.5, '幅の範囲外 ' + s + 'm')
  }
}
for (const station of [0, 980, 2950, 4000, 5700, 6000, 6900]) {
  assert.equal(d.getRoadWidthAtDistance(station), d.getCensusRoadWidthAtDistance(station))
}
assert.ok(d.getRoadWidthAtDistance(1010) > d.getCensusRoadWidthAtDistance(1010) + 0.3,
  '1km付近の白線幅が反映されていません')
for (const station of [4295, 4330, 4350, 4370, 5205, 5210, 5215]) {
  assert.ok(d.getRoadWidthAtDistance(station) > d.getCensusRoadWidthAtDistance(station) + 1,
    '画像で確認した拡幅がありません ' + station + 'm')
}
assert.ok(d.getRoadWidthAtDistance(5185) > d.getCensusRoadWidthAtDistance(5185) + 0.7,
  '5.2km手前の白線幅が反映されていません')

// 幅の補正にガードレールも追従することを確認する。
for (const station of [140, 2000, 3625, 4800, 6425]) {
  const index = d.ROAD_RENDER_POINTS.findIndex(p => Math.abs(p.distanceMeters - station) < 0.001)
  assert.ok(index >= 0)
  const p = d.ROAD_RENDER_POINTS[index]
  for (const side of [-1, 1]) {
    const rail = d.getGuardrailCenter(d.ROAD_RENDER_POINTS, index, side)
    const offset = Math.hypot(rail.x - p.x, rail.z - p.z)
    assert.ok(Math.abs(offset - (d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
      + d.GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS)) < 0.00001)
  }
}
console.log('道路幅検証成功: ' + rows.length + '断面 / 白線間隔RMSE '
  + Math.sqrt(baselineError / rows.length).toFixed(2) + '→'
  + Math.sqrt(observedError / rows.length).toFixed(2) + 'm / 白線位置RMSE '
  + Math.sqrt(originalPositionError / (rows.length * 2)).toFixed(2) + '→'
  + Math.sqrt(correctedPositionError / (rows.length * 2)).toFixed(2) + 'm')
