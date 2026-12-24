import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const baseline = JSON.parse(await readFile(new URL('./fixtures/terrain-relief-baseline.json', import.meta.url), 'utf8'))
const lp = (await readFile(new URL('../docs/data/shizuoka-lp-dense-profile.csv', import.meta.url), 'utf8'))
  .trim().split('\n').slice(1).map(line => line.split(','))
const observedRise = Number(lp.at(-1)[4]) - Number(lp[0][4])
const bundleOptions = {
  stdin: {
    contents: `
      export * from './terrainHeight'
      export * from './shizuokaTerrain'
      export * from './terrainHillside'
      export { getSummitTerrainHeight } from './summitTerrain'
      export { getDistantTerrainHeight } from './distantTerrain'
      export { getFoldedTerrainHeight } from './foldedTerrain'
      export { getTerrainReferenceHeight } from './terrainReferenceHeight'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export * from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS, createRoadRenderPoints, getRoadRenderPointAtDistance } from './roadGeometry'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
}
// 旧基準の再現には追加の道路幅・中心補正を無効にした線形を使う。
const legacyBundle = await build({ ...bundleOptions, plugins: [{
  name: 'legacy-road-profiles',
  setup(builder) {
    builder.onLoad({ filter: /observedRoadNetworkProfiles\.ts$/ }, () => ({
      contents: 'export const NETWORK_ROAD_SPANS = []; export const NETWORK_ROAD_CENTERS = []', loader: 'ts',
    }))
    builder.onLoad({ filter: /observedRoadLocalProfiles\.ts$/ }, () => ({
      contents: 'export const LOCAL_ROAD_SPANS = []; export const LOCAL_ROAD_CENTERS = []', loader: 'ts',
    }))
    // 保存基準は擁壁背面の補正前。補正自体は専用の断面検証で確認する。
    builder.onLoad({ filter: /[/\\]terrainHillside\.ts$/ }, async ({ path }) => {
      const source = await readFile(path, 'utf8')
      assert.ok(source.includes('backfillRiseMeters: 1.8'))
      return { contents: source.replace('backfillRiseMeters: 1.8', 'backfillRiseMeters: 0'), loader: 'ts' }
    })
  },
}] })
const loadBundle = bundle => import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const d = await loadBundle(legacyBundle)
// 線形だけの比較では両側に同じ背面土条件を使う。
const currentData = await loadBundle(await build({ ...bundleOptions, plugins: [{ name: 'same-backfill', setup(builder) {
  builder.onLoad({ filter: /[/\\]terrainHillside\.ts$/ }, async ({ path }) => {
    const source = await readFile(path, 'utf8')
    return { contents: source.replace('backfillRiseMeters: 1.8', 'backfillRiseMeters: 0'), loader: 'ts' }
  })
} }] }))
// 保存済みの固定座標は旧接続距離を使った記録なので、同じ条件で照合する。
const priorData = await loadBundle(await build({ ...bundleOptions, plugins: [{ name: 'prior-distance', setup(builder) {
  builder.onLoad({ filter: /distantTerrain\.ts$/ }, async ({ path }) => {
    const source = await readFile(path, 'utf8')
    assert.ok(source.includes('DISTANT_TERRAIN_START_METERS = 80') && source.includes('DISTANT_TERRAIN_FULL_METERS = 200'))
    return { contents: source.replace('DISTANT_TERRAIN_START_METERS = 80', 'DISTANT_TERRAIN_START_METERS = 120')
      .replace('DISTANT_TERRAIN_FULL_METERS = 200', 'DISTANT_TERRAIN_FULL_METERS = 240'), loader: 'ts' }
  })
  builder.onLoad({ filter: /[/\\]terrainHillside\.ts$/ }, async ({ path }) => {
    const source = await readFile(path, 'utf8')
    return { contents: source.replace('backfillRiseMeters: 1.8', 'backfillRiseMeters: 0'), loader: 'ts' }
  })
} }] }))
const spatialReference = JSON.parse(await readFile(new URL('./fixtures/terrain-alignment-reference.json', import.meta.url), 'utf8'))
// 保存済み基準は水平平滑化前の位置で採取したため、同じ線形で照合する。
const points = d.createRoadRenderPoints(undefined, false), index = d.createRouteSegmentIndex(points)
const current = currentData.ROAD_RENDER_POINTS, currentIndex = currentData.createRouteSegmentIndex(current)
// 旧縦断を復元し、地表補正と縦断変更を除いた地形が従来の基準と一致するか確認する。
const legacyHeight = (distance) => {
  const grades = [[0, 0.02], [2500, 0.05], [5000, 0.03], [7000, 0]]
  const waves = [[470, 1020, 4.8], [1490, 2190, -6.3], [2840, 3380, 5.2],
    [3810, 4520, -6], [4880, 5490, 5.4], [5960, 6410, -3.8]]
  let height = 0
  for (let i = 0; i < grades.length - 1; i++) {
    const [start, a] = grades[i], [end, b] = grades[i + 1]
    const offset = Math.max(0, Math.min(end - start, distance - start))
    height += a * offset + (b - a) * offset ** 2 / (2 * (end - start))
    if (distance <= end) break
  }
  for (const [start, end, amplitude] of waves) {
    if (distance <= start || distance >= end) continue
    const t = (distance - start) / (end - start)
    height += amplitude * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t) ** 2
  }
  return height
}
const legacyPoints = points.map((p) => ({ ...p, y: legacyHeight(p.distanceMeters) }))
const legacyIndex = d.createRouteSegmentIndex(legacyPoints)
assert.ok(baseline.samples.length >= 90)
let maxError = 0, maximumAlignmentTerrainChange = 0
for (const { station, offset, height } of baseline.samples) {
  const p = d.getRoadRenderPointAtDistance(station, points)
  const x = p.x + Math.cos(p.heading) * offset, z = p.z - Math.sin(p.heading) * offset
  const actual = d.getBaseTerrainHeight(x, z, points, index).height
  const currentHeight = currentData.getBaseTerrainHeight(x, z, current, currentIndex).height
  maximumAlignmentTerrainChange = Math.max(maximumAlignmentTerrainChange, Math.abs(currentHeight - actual))
  // 旧歩道橋付近では折返し補正の基準線が変わる。固定座標の旧地形と下の検査で照合する。
  if (station === 4215) continue
  const projection = d.getNearestRouteProjection(x, z, points, index)
  const halfWidth = d.getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2
  const relief = d.getShizuokaTerrainRelief(x, z, points, projection.nearestDistanceMeters, projection.nearestDistance, halfWidth)
  const weight = d.getHillsideGroundWeight(projection.nearestDistanceMeters, projection.signedLateralDistance, halfWidth)
  const hillside = d.getHillsideTerrainRise(x, z, points, projection.nearestDistance, halfWidth)
  const { rawRelief } = d.getShizuokaReliefInputs(x, z, points, projection.nearestDistanceMeters, projection.nearestDistance, halfWidth)
  const hillsideCorrection = d.getShizuokaGroundHeight(x, z) === null ? 0 : (rawRelief - hillside - relief) * weight
  if (projection.nearestDistance <= halfWidth + 3) assert.equal(relief, 0, '道路と側溝付近の起伏を変更しています')
  const oldProjection = d.getNearestRouteProjection(x, z, legacyPoints, legacyIndex)
  const newReference = d.getTerrainReferenceHeight(x, z, points, projection.nearestHeight, projection.nearestDistance, halfWidth)
  const oldReference = d.getTerrainReferenceHeight(x, z, legacyPoints, oldProjection.nearestHeight, oldProjection.nearestDistance, halfWidth)
  const previousHeight = height + relief + hillsideCorrection + newReference - oldReference
  const folded = d.getFoldedTerrainHeight(x, z, points, projection.nearestDistance, projection.nearestDistanceMeters,
    projection.nearestHeight, halfWidth, previousHeight)
  const summit = d.getSummitTerrainHeight(x, z, points, projection.nearestDistance, halfWidth, folded)
  const expected = d.getDistantTerrainHeight(x, z, points, projection.nearestDistance, summit)
  const error = Math.abs(actual - expected)
  maxError = Math.max(maxError, error)
  assert.ok(error <= 0.01, `公開標高の加算前の起伏と不一致 ${station}m / 横断${offset}m: ${actual}m（基準${height}m）`)
}
let spatialMax = 0
const priorPoints = priorData.ROAD_RENDER_POINTS, priorIndex = priorData.createRouteSegmentIndex(priorPoints)
for (const [x, z, height] of spatialReference.samples) {
  const error = Math.abs(priorData.getBaseTerrainHeight(x, z, priorPoints, priorIndex).height - height)
  spatialMax = Math.max(spatialMax, error)
}
assert.ok(spatialReference.originalCount === baseline.samples.length && spatialReference.samples.length > 1000)
assert.ok(spatialMax < 0.5, `固定座標での地形変化が大きすぎます ${spatialMax.toFixed(3)}m`)
const rise = points[points.length - 1].y - points[0].y
assert.ok(maximumAlignmentTerrainChange < 0.2,
  `同一座標での地形高変化が大きすぎます ${maximumAlignmentTerrainChange.toFixed(3)}m`)
assert.ok(Math.abs(rise - observedRise) < 0.001, '道路全体の高低差が公開LP格子と一致しません')
console.log(`起伏保持検証成功: ${baseline.sourceCommit} 基準${baseline.samples.length}点 / 最大差${maxError.toFixed(4)}m / 固定座標${spatialReference.samples.length}点の変化最大${spatialMax.toFixed(3)}m / 水平平滑化による地形差最大${maximumAlignmentTerrainChange.toFixed(3)}m / 道路高低差${rise.toFixed(2)}m`)
