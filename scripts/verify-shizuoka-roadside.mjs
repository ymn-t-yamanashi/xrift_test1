import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './shizuokaTerrain'
      export * from './terrainHeight'
      export * from './terrainReferenceHeight'
      export * from './terrainHillside'
      export * from './roadGeometry'
      export * from './routeSpatialIndex'
      export { TUNNEL } from './route'
      export { getRoadSurfaceWidthAtDistance } from './constants'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const sample = (x, z) => {
  const p = d.getNearestRouteProjection(x, z, points, index)
  const half = d.getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2
  const edge = p.nearestDistance - half
  const ground = d.getShizuokaRoadsideGroundHeight(x, z) ?? d.getShizuokaGroundHeight(x, z)
  assert.notEqual(ground, null)
  const { rawRelief, baseRelief: base } = d.getShizuokaReliefInputs(x, z, points, p.nearestDistanceMeters, p.nearestDistance, half)
  const relief = d.getShizuokaTerrainRelief(x, z, points, p.nearestDistanceMeters, p.nearestDistance, half)
  const correction = relief - base
  assert.ok(Math.abs(correction - d.getShizuokaRoadsideCorrection(x, z, points, edge, rawRelief, base)) < 1e-8)
  assert.ok(Math.abs(correction) <= 0.35 * Math.max(0, edge - 3) + 1e-8)
  if (edge <= 3 || edge >= 55) assert.ok(Math.abs(correction) < 1e-8)
  const height = d.getTerrainHeight(x, z, points, index).height
  return { ground, height, previous: height - correction, station: p.nearestDistanceMeters }
}
for (const section of [...d.ESTIMATED_HILLSIDES, d.TUNNEL]) {
  const p = d.getRoadRenderPointAtDistance((section.fromMeters + section.toMeters) / 2)
  const x = p.x - Math.cos(p.heading) * 20, z = p.z + Math.sin(p.heading) * 20
  assert.equal(d.getShizuokaRoadsideCorrection(x, z, points, 16, 10, 0), 0, '既存の斜面・隧道が変わっています')
}
let previousError = 0, currentError = 0, count = 0
const offsets = [4, 6, 8, 12, 18, 25, 35]
for (let station = 0; station < 6950; station += 10) {
  const p = d.getRoadRenderPointAtDistance(station), half = d.getRoadSurfaceWidthAtDistance(station) / 2
  for (const side of [-1, 1]) {
    const samples = offsets.map((offset) => {
      const k = (half + offset) * side
      return sample(p.x - Math.cos(p.heading) * k, p.z + Math.sin(p.heading) * k)
    })
    if (samples.some((s) => Math.abs(s.station - station) > 20)) continue
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i], b = samples[i + 1], dx = offsets[i + 1] - offsets[i]
      const groundSlope = (b.ground - a.ground) / dx
      previousError += ((b.previous - a.previous) / dx - groundSlope) ** 2
      currentError += ((b.height - a.height) / dx - groundSlope) ** 2
      count++
    }
  }
}
const before = Math.sqrt(previousError / count), after = Math.sqrt(currentError / count)
assert.ok(count > 7000 && after < before * 0.85, '公開地表の横断勾配への近似が改善していません')
console.log(`道路脇の横断検証成功: ${count}区間 / 勾配の二乗平均平方根差 ${before.toFixed(3)}→${after.toFixed(3)}`)
