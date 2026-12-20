import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './terrainHeight'; export * from './terrainHillside'
      export * from './shizuokaTerrain'; export * from './roadGeometry'
      export * from './routeSpatialIndex'; export * from './constants'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)

for (const section of d.ESTIMATED_HILLSIDES) {
  const mid = (section.fromMeters + section.toMeters) / 2
  const half = d.getRoadSurfaceWidthAtDistance(mid) / 2
  for (const [station, signed] of [[section.fromMeters, section.side * (half + 20)],
    [section.toMeters, section.side * (half + 20)], [mid, section.side * (half + 3)],
    [mid, section.side * (half + 75)], [mid, -section.side * (half + 20)]]) {
    assert.equal(d.getHillsideGroundWeight(station, signed, half), 0)
  }
  let before = 0, after = 0, count = 0
  for (let station = section.fromMeters + 2; station < section.toMeters - 2; station += 2) {
    const p = d.getRoadRenderPointAtDistance(station)
    const width = d.getRoadSurfaceWidthAtDistance(station) / 2
    let previous = null
    for (let edge = 3; edge <= 45; edge += 2) {
      const offset = (width + edge) * section.side
      const x = p.x - Math.cos(p.heading) * offset, z = p.z + Math.sin(p.heading) * offset
      const q = d.getNearestRouteProjection(x, z, points, index)
      if (Math.abs(q.nearestDistanceMeters - station) > 12) { previous = null; continue }
      const ground = d.getShizuokaRoadsideGroundHeight(x, z) ?? d.getShizuokaGroundHeight(x, z)
      assert.notEqual(ground, null)
      const roadHalf = d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2
      const height = d.getTerrainHeight(x, z, points, index).height
      const { rawRelief } = d.getShizuokaReliefInputs(x, z, points, q.nearestDistanceMeters, q.nearestDistance, roadHalf)
      const hillside = d.getHillsideTerrainRise(x, z, points, q.nearestDistance, roadHalf)
      const relief = d.getShizuokaTerrainRelief(x, z, points, q.nearestDistanceMeters, q.nearestDistance, roadHalf)
      const weight = d.getHillsideGroundWeight(q.nearestDistanceMeters, q.signedLateralDistance, roadHalf)
      const old = height - (rawRelief - hillside - relief) * weight
      if (previous) {
        const slope = (ground - previous.ground) / 2
        before += ((old - previous.old) / 2 - slope) ** 2
        after += ((height - previous.height) / 2 - slope) ** 2
        count++
      }
      previous = { ground, height, old }
    }
  }
  const rmsBefore = Math.sqrt(before / count), rmsAfter = Math.sqrt(after / count)
  assert.ok(count > 500 && rmsAfter < rmsBefore * 0.9, `${section.fromMeters}mの横断勾配が改善していません`)
  console.log(`${section.fromMeters}m斜面の公開地表との勾配差 ${rmsBefore.toFixed(3)}→${rmsAfter.toFixed(3)}`)
}
