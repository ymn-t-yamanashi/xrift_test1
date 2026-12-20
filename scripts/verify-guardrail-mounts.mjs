import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './guardrailGeometry'
      export * from './roadFixtures'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { ROUTE_LENGTH_METERS } from './route'
      export { getTerrainHeight } from './terrainHeight'
      export { getTerrainPlacementHeight } from './terrainPlacement'
      export { createRouteSegmentIndex } from './routeSpatialIndex'
      export * from './spatialInstances'
      export { BoxGeometry, MeshStandardMaterial, Matrix4, Vector3, PerspectiveCamera } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const pointIndices = new Map(points.map((point, i) => [point.distanceMeters, i]))
const dimensions = d.GUARDRAIL_GEOMETRY
let count = 0
let beforeHeightError = 0, afterHeightError = 0
const postInstances = []
for (const side of [-1, 1]) {
  const stations = new Set([
    ...d.getGuardrailPostDistances(d.ROUTE_LENGTH_METERS).filter((station) => d.hasGuardrailAt(station, side)),
    ...d.getGuardrailTerminalPostDistances(d.ROUTE_LENGTH_METERS, side),
  ])
  for (const station of stations) {
    const i = pointIndices.get(station)
    assert.notEqual(i, undefined, `支柱の距離アンカーがありません ${station}`)
    const center = d.getGuardrailCenter(points, i, side)
    const { post, spacer, bolt } = d.getGuardrailPostAssembly(points, i, side)
    postInstances.push({ matrix: new d.Matrix4().makeTranslation(...post.position) })
    const outward = [Math.cos(post.yaw), -Math.sin(post.yaw)]
    const offset = ({ position: [x, , z] }) => (x - center.x) * outward[0] + (z - center.z) * outward[1]
    assert.ok(Math.abs(offset(post) - dimensions.postSetbackMeters) < 1e-8)
    assert.ok(Math.abs(offset(spacer) - dimensions.spacerDepthMeters / 2) < 1e-8)
    assert.ok(Math.abs(offset(bolt) + dimensions.boltDepthMeters / 2) < 1e-8)
    assert.equal(spacer.position[1], center.y)
    assert.equal(bolt.position[1], center.y)
    assert.ok(dimensions.spacerDepthMeters > dimensions.postSetbackMeters - dimensions.postDiameterMeters / 2,
      '金具が支柱に届きません')
    assert.ok(dimensions.postSetbackMeters - dimensions.postDiameterMeters / 2 > dimensions.beamCorrugationDepthMeters,
      '支柱が梁に食い込んでいます')
    const bottom = post.position[1] - (dimensions.postHeightMeters + dimensions.postEmbedMeters) / 2
    const top = post.position[1] + (dimensions.postHeightMeters + dimensions.postEmbedMeters) / 2
    const surfaceAt = (x, z) => d.getTerrainPlacementHeight(x, z, points, index, d.getTerrainHeight(x, z, points, index))
    const ground = surfaceAt(post.position[0], post.position[2])
    const centerSurface = surfaceAt(center.x, center.z)
    const beamHeight = center.y - centerSurface
    beforeHeightError += (points[i].y - centerSurface) ** 2
    afterHeightError += (beamHeight - dimensions.beamCenterHeightMeters) ** 2
    assert.ok(ground - bottom >= 0.1 && top >= center.y, `支柱の接地・高さが不正です ${station}`)
    assert.ok(beamHeight >= 0.38 && beamHeight <= 0.70, `梁の地上高が不正です ${station}m / ${beamHeight.toFixed(3)}m`)
    count += 1
  }
}
assert.ok(count > 1000)
assert.ok(afterHeightError < beforeHeightError * 0.01, '梁の地上高のばらつきが改善していません')
const geometry = new d.BoxGeometry(), material = new d.MeshStandardMaterial()
const postCells = d.groupSpatialInstances(postInstances, 160)
assert.equal(postCells.reduce((sum, cell) => sum + cell.entries.length, 0), count)
assert.ok(dimensions.postVisibleDistanceMeters >= 200 && dimensions.postVisibleDistanceMeters > dimensions.mountVisibleDistanceMeters)
for (const { entries } of postCells) {
  const postLod = d.createDistanceLimitedInstanceCell(entries, geometry, material, dimensions.postVisibleDistanceMeters, true)
  postLod.updateMatrixWorld(true)
  const camera = new d.PerspectiveCamera()
  for (const { matrix } of entries) {
    camera.position.setFromMatrixPosition(matrix).add(new d.Vector3(dimensions.postVisibleDistanceMeters * 0.75, 0, 0))
    camera.updateMatrixWorld(true); postLod.update(camera)
    assert.equal(postLod.getCurrentLevel(), 0, '近距離の支柱が区画ごと消えています')
  }
  camera.position.copy(postLod.position).add(new d.Vector3(postLod.levels[1].distance + 1, 0, 0))
  camera.updateMatrixWorld(true); postLod.update(camera)
  assert.equal(postLod.getCurrentLevel(), 1)
  d.disposeDistanceLimitedInstanceCell(postLod)
}
const entries = [0, 20].map((x) => ({ matrix: new d.Matrix4().makeTranslation(x, 3, 5) }))
const lod = d.createDistanceLimitedInstanceCell(entries, geometry, material, dimensions.mountVisibleDistanceMeters, true)
lod.updateMatrixWorld(true)
const mesh = lod.levels[0].object
assert.equal(mesh.count, entries.length)
assert.equal(mesh.castShadow, true)
for (let i = 0; i < entries.length; i += 1) {
  const actual = new d.Matrix4()
  mesh.getMatrixAt(i, actual)
  actual.premultiply(lod.matrixWorld)
  assert.ok(actual.elements.every((v, j) => Math.abs(v - entries[i].matrix.elements[j]) < 1e-6))
}
const camera = new d.PerspectiveCamera()
camera.position.copy(lod.position).add(new d.Vector3(lod.levels[1].distance + 1, 0, 0))
camera.updateMatrixWorld(true)
lod.update(camera)
assert.equal(lod.getCurrentLevel(), 1)
assert.throws(() => d.createDistanceLimitedInstanceCell([], geometry, material, 55, true), RangeError)
d.disposeDistanceLimitedInstanceCell(lod)
geometry.dispose()
material.dispose()
console.log(`防護柵取付検証成功: ${count}箇所 / 梁の地上高の二乗平均平方根差 ${(Math.sqrt(beforeHeightError / count) * 100).toFixed(2)}→${(Math.sqrt(afterHeightError / count) * 100).toFixed(2)}cm / 支柱・金具・ボルト`)
