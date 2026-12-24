import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const entry = `
  export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'
  export { getTerrainHeight, getBaseTerrainHeight } from './terrainHeight'
  export { getTerrainPlacementHeight } from './terrainPlacement'
  export { getSummitTerrainWeight, getSummitTerrainHeight } from './summitTerrain'
  export { getShizuokaGroundHeight, getShizuokaRoadsideGroundHeight } from './shizuokaTerrain'
  export { createRouteSegmentIndex } from './routeSpatialIndex'
  export { getRoadSurfaceWidthAtDistance } from './constants'
  export { getShizuokaCrossSectionWeight } from './shizuokaCrossSectionTerrain'
  export { SHIZUOKA_ROAD_ELEVATION_DATUM } from './shizuokaRoadProfile'
  export { SUMMIT_SURFACE_BOUNDARY } from './summitRoadSurfaceData'
`
const load = async (original, beforeCut = false) => {
  const bundle = await build({
    stdin: { contents: entry, resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
    bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: [{
      name: 'summit-terrain-only',
      setup(builder) {
        builder.onLoad({ filter: /[/\\]terrainHeight\.ts$/ }, async ({ path }) => {
          const source = await fs.readFile(path, 'utf8')
          const line = '  height = getSummitTerrainHeight(x, z, points, nearestDistance, roadHalfWidth, height)\n'
          const distant = '  height = getDistantTerrainHeight(x, z, points, nearestDistance, height)\n'
          assert.ok(source.includes(line))
          assert.ok(source.includes(distant))
          // 遠方地形は別の検証で確認し、山頂の補間を単独で照合する。
          let contents = source.replace(distant, '').replace(line, original ? '' : line)
          if (beforeCut) {
            const cut = '  const margin = 4, b = summitBounds'
            assert.ok(contents.includes(cut))
            contents = contents.replace(cut, '  if (true) return ground\n' + cut)
          }
          return { contents, loader: 'ts' }
        })
      },
    }],
  })
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
}
const current = await load(false), original = await load(true), preCut = await load(false, true)
const points = current.ROAD_RENDER_POINTS
const index = current.createRouteSegmentIndex(points)
const preCutIndex = preCut.createRouteSegmentIndex(preCut.ROAD_RENDER_POINTS)
const originalIndex = original.createRouteSegmentIndex(original.ROAD_RENDER_POINTS)
const datum = current.SHIZUOKA_ROAD_ELEVATION_DATUM
const boundary = current.SUMMIT_SURFACE_BOUNDARY.flat()
const bounds = [Math.min(...boundary.map(p => p[0])) - 4, Math.max(...boundary.map(p => p[0])) + 4,
  Math.min(...boundary.map(p => p[1])) - 4, Math.max(...boundary.map(p => p[1])) + 4]
let cutSamples = 0
const at = (station, offset) => {
  const p = current.getRoadRenderPointAtDistance(station)
  const n = current.getRoadCorridorNormalAtDistance(points, station)
  return [p.x + n.x * offset, p.z + n.z * offset]
}
let protectedCount = 0, samples = 0, before = 0, after = 0, beforeMesh = 0, afterMesh = 0, maxBlendError = 0
for (let station = 6040; station <= 6980; station += 5) {
  for (const side of [-1, 1]) for (const offset of [0, 4, 8, 12, 20, 30, 40, 60, 80, 110, 140]) {
    const [x, z] = at(station, side * offset)
    const ground = current.getTerrainHeight(x, z, points, index)
    const base = current.getBaseTerrainHeight(x, z, points, index)
    const old = original.getBaseTerrainHeight(x, z, original.ROAD_RENDER_POINTS, originalIndex)
    const half = current.getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2
    const uncut = preCut.getTerrainHeight(x, z, preCut.ROAD_RENDER_POINTS, preCutIndex)
    assert.ok(ground.height <= uncut.height + 1e-9, '舗装下の切土で地表が上昇しています')
    if (ground.height < uncut.height - 1e-9) {
      assert.ok(x >= bounds[0] && x <= bounds[1] && z >= bounds[2] && z <= bounds[3], '山頂舗装から離れた地形が変化しています')
      cutSamples++
    }
    const weight = current.getSummitTerrainWeight(x, z, points, ground.distanceToRoad, half)
    assert.ok(weight >= 0 && weight <= 1)
    if (ground.distanceToRoad <= half + 8 || (station <= 6380 && offset <= 12)) {
      assert.equal(weight, 0, `保護範囲の重み ${station}m`)
    }
    const raw = current.getShizuokaRoadsideGroundHeight(x, z) ?? current.getShizuokaGroundHeight(x, z)
    if (weight === 0 || raw === null) {
      assert.equal(base.height, old.height, `保護範囲の地表 ${station}m`)
      protectedCount++
      continue
    }
    const target = raw - datum.originMeters + datum.endCorrectionMeters
    const expected = old.height + (target - old.height) * weight
    maxBlendError = Math.max(maxBlendError, Math.abs(base.height - expected))
    assert.ok(Math.abs(base.height - expected) < 1e-8, `地表の接続 ${station}m`)
    if (station < 6450 || offset < 30 || offset > 110) continue
    const mesh = current.getTerrainPlacementHeight(x, z, points, index, ground)
    const oldMesh = original.getTerrainPlacementHeight(x, z, original.ROAD_RENDER_POINTS, originalIndex, old)
    before += Math.abs(old.height - target); after += Math.abs(ground.height - target)
    beforeMesh += Math.abs(oldMesh - target); afterMesh += Math.abs(mesh - target)
    samples++
  }
}
assert.ok(protectedCount > 1000 && samples > 300)
assert.ok(cutSamples > 0, '山頂舗装下の切土がありません')
assert.ok(after < before && afterMesh < beforeMesh, '公開標高との差が減っていません')
console.log(`山頂地形 ${samples}点、連続地表の平均絶対差 ${(before / samples).toFixed(3)}→${(after / samples).toFixed(3)}m、配置面 ${(beforeMesh / samples).toFixed(3)}→${(afterMesh / samples).toFixed(3)}m、保護 ${protectedCount}点、接続誤差 ${maxBlendError.toExponential(1)}m`)
