import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export * from './guardrailGeometry'
    export { OBSERVED_LOW_RETAINING_WALLS, hasGuardrailAt, GUARDRAIL_GEOMETRY, GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS } from './roadFixtures'
    export { ROAD_RENDER_POINTS, getRoadCorridorNormal, getRoadRenderPointAtDistance } from './roadGeometry'
    export { getRoadSurfaceWidthAtDistance } from './constants'
    export { getTerrainShoulderSurfaceHeight } from './terrainShoulderSurface'
    export { createRouteSegmentIndex } from './routeSpatialIndex'
  ` },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const byStation = new Map(points.map((p, i) => [Math.round(p.distanceMeters * 10), i]))
let count = 0, minClearance = Infinity
for (const wall of d.OBSERVED_LOW_RETAINING_WALLS) {
  if ('replacesGuardrail' in wall && wall.replacesGuardrail) continue
  const samples = d.getGuardrailSampleIndices(points, wall.side, 1)
    .filter(i => points[i].distanceMeters >= wall.fromDistanceMeters - 2 && points[i].distanceMeters <= wall.toDistanceMeters + 2)
  let segment = 0
  for (let tick = wall.fromDistanceMeters * 10; tick <= wall.toDistanceMeters * 10; tick++) {
    const station = tick / 10, i = byStation.get(tick)
    assert.notEqual(i, undefined)
    assert.ok(d.hasGuardrailAt(station, wall.side))
    const p = points[i], n = d.getRoadCorridorNormal(points, i), rail = d.getGuardrailCenter(points, i, wall.side)
    const half = d.getRoadSurfaceWidthAtDistance(station) / 2
    const lateral = ((rail.x - p.x) * n.x + (rail.z - p.z) * n.z) * wall.side
    const wallBack = half + wall.centerOffsetFromRoadEdgeMeters + 0.22
    const gap = lateral - d.GUARDRAIL_GEOMETRY.beamCorrugationDepthMeters - wallBack
    minClearance = Math.min(minClearance, gap)
    assert.ok(gap >= 0.045, `擁壁と梁が重なっています ${station}m / ${gap}`)
    const post = d.getGuardrailPostAssembly(points, i, wall.side).post.position
    const postLateral = ((post[0] - p.x) * n.x + (post[2] - p.z) * n.z) * wall.side
    assert.ok(postLateral - d.GUARDRAIL_GEOMETRY.postDiameterMeters / 2 > wallBack + 0.1)
    // 実際に描画する梁の断面間も、曲線上の壁背面から離れていることを確認する。
    while (segment + 1 < samples.length && points[samples[segment + 1]].distanceMeters < station) segment++
    const a = samples[segment], b = samples[segment + 1]
    assert.notEqual(b, undefined)
    const start = d.getGuardrailCenter(points, a, wall.side), end = d.getGuardrailCenter(points, b, wall.side)
    const t = (station - points[a].distanceMeters) / (points[b].distanceMeters - points[a].distanceMeters)
    const x = start.x + (end.x - start.x) * t, z = start.z + (end.z - start.z) * t
    const drawnLateral = ((x - p.x) * n.x + (z - p.z) * n.z) * wall.side
    assert.ok(drawnLateral - d.GUARDRAIL_GEOMETRY.beamCorrugationDepthMeters - wallBack >= 0.03,
      `梁の描画区間が壁に重なります ${station}m`)
    count++
  }
  for (const station of [wall.fromDistanceMeters - 4, wall.toDistanceMeters + 4])
    assert.equal(d.getPhysicalGuardrailClearance(station, wall.side), d.GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS)
}
for (const station of [5754, 5755, 5760]) for (const side of [-1, 1]) {
  if (!d.hasGuardrailAt(station, side)) continue
  const rail = d.getGuardrailCenter(points, byStation.get(station * 10), side)
  const surface = d.getTerrainShoulderSurfaceHeight(rail.x, rail.z, points, index)
  assert.notEqual(surface, null)
  assert.ok(Math.abs(rail.y - surface - d.GUARDRAIL_GEOMETRY.beamCenterHeightMeters) < 1e-7)
}
assert.ok(count > 200)
console.log(`擁壁・防護柵検証成功: ${count}断面 / 梁と壁の最小余裕 ${(minClearance * 100).toFixed(1)}cm`)
