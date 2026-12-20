import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './mappedRoadArea'
      export { PLATEAU_ROAD_AREAS } from './plateauRoadAreaData'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { createRouteSegmentIndex } from './routeSpatialIndex'
      export { createRoadsideGrass } from './roadsideGrass'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
// CityGML原本から別途計算した道路面の内外。順に起点から100〜6800m。
const samples = [
  [[92.43, 38.18], [90.71, 42.34]], [[738, 104.69], [737.05, 109.34]],
  [[849.73, 738.52], [846.17, 740.85]], [[859.52, 1418.16], [864.49, 1418.73]],
  [[1169.96, 1800.66], [1175.2, 1800.32]], [[1418.12, 1346.75], [1419.19, 1351.63]],
  [[1771, 1277], [1769.87, 1281.1]], [[1779.11, 933.43], [1774.65, 934.04]],
  [[2326.35, 764.87], [2326.63, 761.13]], [[2383.78, 627.12], [2382.1, 623.21]],
]
for (const [inside, outside] of samples) {
  assert.ok(d.isNearMappedRoadArea(...inside), `道路面内の判定がありません ${inside}`)
  assert.equal(d.isNearMappedRoadArea(...outside), false, `道路面外の誤判定 ${outside}`)
}
assert.equal(d.isNearMappedRoadArea(NaN, 0), false)
assert.equal(d.isNearMappedRoadArea(0, 0, -1), false)
assert.equal(new Set(d.PLATEAU_ROAD_AREAS.map(a => a.id)).size, d.PLATEAU_ROAD_AREAS.length)
for (const area of d.PLATEAU_ROAD_AREAS) for (const ring of area.rings) {
  assert.ok(ring.length >= 3 && ring.every(p => p.length === 2 && p.every(Number.isFinite)))
}
const points = d.ROAD_RENDER_POINTS
const grass = d.createRoadsideGrass(points, d.createRouteSegmentIndex(points), () => true)
assert.ok(grass.length > 30000)
for (const p of grass) assert.equal(d.isNearMappedRoadArea(p.x, p.z, 0.2), false)
console.log(`PLATEAU道路面検証成功: ${d.PLATEAU_ROAD_AREAS.length}面 / 原本照合${samples.length}組 / 草${grass.length}株`)
