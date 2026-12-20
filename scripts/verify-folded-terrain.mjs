import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const entry = `
  export { getTerrainHeight } from './terrainHeight'
  export { getTerrainPlacementHeight } from './terrainPlacement'
  export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'
  export { createRouteSegmentIndex } from './routeSpatialIndex'
  export { getRoadSurfaceWidthAtDistance, WORLD_CONFIG } from './constants'
  export { getShizuokaGroundHeight, getShizuokaRoadsideGroundHeight } from './shizuokaTerrain'
  export { SHIZUOKA_ROAD_ELEVATION_DATUM } from './shizuokaRoadProfile'
`
const load = async (original) => {
  const bundle = await build({
    stdin: { contents: entry, resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
    bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: original ? [{
      name: 'original-reference',
      setup(builder) {
        builder.onLoad({ filter: /[/\\]terrainHeight\.ts$/ }, async ({ path }) => {
          const source = await fs.readFile(path, 'utf8')
          const line = '  height = getFoldedTerrainHeight(x, z, points, nearestDistance, nearestDistanceMeters, nearestHeight, roadHalfWidth, height)\n'
          assert.ok(source.includes(line))
          return { contents: source.replace(line, ''), loader: 'ts' }
        })
        builder.onLoad({ filter: /[/\\]terrainReferenceHeight\.ts$/ }, async ({ path }) => {
          const source = await fs.readFile(path, 'utf8')
          const line = 'const protection = originalProtection + (1 - originalProtection) * fold'
          assert.ok(source.includes(line))
          return { contents: source.replace(line, 'const protection = originalProtection'), loader: 'ts' }
        })
      },
    }] : [],
  })
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
}
const current = await load(false), original = await load(true)
const prepare = (data) => {
  const points = data.ROAD_RENDER_POINTS, index = data.createRouteSegmentIndex(points)
  const ground = (x, z) => data.getTerrainHeight(x, z, points, index)
  const placement = (x, z) => data.getTerrainPlacementHeight(x, z, points, index, ground(x, z))
  return { points, index, ground, placement }
}
const a = prepare(original), b = prepare(current)
let maxRoadError = 0, protectedSamples = 0
for (let station = 0; station <= 6980; station += 10) {
  const p = current.getRoadRenderPointAtDistance(station)
  const n = current.getRoadCorridorNormalAtDistance(b.points, station)
  const half = current.getRoadSurfaceWidthAtDistance(station) / 2
  for (const offset of [-half - 3, -half, 0, half, half + 3]) {
    const x = p.x + n.x * offset, z = p.z + n.z * offset
    const g = b.ground(x, z)
    const nearestHalf = current.getRoadSurfaceWidthAtDistance(g.distanceMeters) / 2
    if (g.distanceToRoad > nearestHalf + current.WORLD_CONFIG.terrainRoadCutMargin + 1e-8) continue
    maxRoadError = Math.max(maxRoadError, Math.abs(g.height - a.ground(x, z).height))
    protectedSamples++
  }
}
assert.ok(protectedSamples > 3000 && maxRoadError < 1e-8, '道路直近の地表が変化しています')

const slope = (height, x, z) => Math.hypot(
  (height(x + 1, z) - height(x - 1, z)) / 2,
  (height(x, z + 1) - height(x, z - 1)) / 2,
)
let maxBefore = 0, maxAfter = 0, beforeSquared = 0, afterSquared = 0, steepSamples = 0
let sourceBefore = 0, sourceAfter = 0, sourceSamples = 0
// 山頂への折返しとその下を通る区間の間を、描画三角形の高さで検査する。
for (let x = 2280; x <= 2450; x += 2) for (let z = 520; z <= 700; z += 2) {
  const before = slope(a.placement, x, z), after = slope(b.placement, x, z)
  maxBefore = Math.max(maxBefore, before); maxAfter = Math.max(maxAfter, after)
  if (before > 3) {
    beforeSquared += before ** 2; afterSquared += after ** 2; steepSamples++
    const raw = current.getShizuokaRoadsideGroundHeight(x, z) ?? current.getShizuokaGroundHeight(x, z)
    if (raw !== null) {
      const datum = current.SHIZUOKA_ROAD_ELEVATION_DATUM
      const station = b.ground(x, z).distanceMeters
      const target = raw - datum.originMeters + datum.endCorrectionMeters * station / datum.lengthMeters
      sourceBefore += Math.abs(a.placement(x, z) - target)
      sourceAfter += Math.abs(b.placement(x, z) - target)
      sourceSamples++
    }
  }
}
assert.ok(steepSamples >= 30 && maxAfter < maxBefore * 0.7,
  `折返しの急な段差が改善していません ${maxBefore.toFixed(2)}→${maxAfter.toFixed(2)} / ${steepSamples}点`)
const rmsBefore = Math.sqrt(beforeSquared / steepSamples), rmsAfter = Math.sqrt(afterSquared / steepSamples)
assert.ok(rmsAfter < rmsBefore * 0.8, '急斜面の勾配差が改善していません')
assert.ok(sourceSamples >= 30 && sourceAfter < sourceBefore * 0.7, '公開地表との差が改善していません')
console.log(`折返し地形検証成功: 道路保護${protectedSamples}点・最大差${maxRoadError.toFixed(6)}m / 描画面最大勾配${maxBefore.toFixed(2)}→${maxAfter.toFixed(2)} / 急斜面${steepSamples}点のRMS ${rmsBefore.toFixed(2)}→${rmsAfter.toFixed(2)}`)
