import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './roadsideGrass'
      export * from './mobileRoadsideGrass'
      export * from './roadGeometry'
      export * from './routeSpatialIndex'
      export * from './terrainHeight'
      export * from './terrainPlacement'
      export * from './terrainShoulder'
      export * from './vegetationMap'
      export { isNearMappedBuilding } from './mappedBuildings'
      export { getSummitParkingLayout, isInsideSummitParkingFootprint } from './summitFacilities'
      export { isInsideDigitalTowerSite } from './digitalTower'
      export { OBSERVED_THEATRE_MUSEUM_SIGN } from './roadFixtures'
      export * from './constants'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const near = d.createRoadsideGrassGeometry(), far = d.createRoadsideGrassGeometry(true)
for (const geometry of [near, far]) {
  for (const name of ['position', 'normal', 'color']) {
    assert.ok(geometry.getAttribute(name).array.every(Number.isFinite))
  }
  geometry.computeBoundingBox()
  assert.ok(geometry.boundingBox.max.y <= 0.421 && geometry.boundingBox.min.y >= -0.091)
}
assert.equal(near.getAttribute('position').count / 3, 75)
assert.equal(far.getAttribute('position').count / 3, 9)
const vertices = near.getAttribute('position')
let bladeRadius = 0
for (let i = 0; i < vertices.count; i++) bladeRadius = Math.max(bladeRadius, Math.hypot(vertices.getX(i), vertices.getZ(i)))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const parking = d.getSummitParkingLayout(points), sign = d.OBSERVED_THEATRE_MUSEUM_SIGN
const frame = d.getRoadRenderPointAtDistance(sign.distanceMeters)
const signX = frame.x - Math.cos(frame.heading) * sign.lateralOffsetMeters * sign.side
const signZ = frame.z + Math.sin(frame.heading) * sign.lateralOffsetMeters * sign.side
const clear = (x, z, radius) => !d.isNearMappedBuilding(x, z, radius)
  && !d.isInsideSummitParkingFootprint(x, z, parking, radius) && !d.isInsideDigitalTowerSite(x, z, radius)
  && Math.hypot(x - signX, z - signZ) > sign.widthMeters / 2 + radius
const plants = d.createRoadsideGrass(points, index, clear)
assert.ok(plants.length > 45000 && plants.length < 80000, '草株数が範囲外です')
let shoulder = 0, minEdge = Infinity
for (const p of plants) {
  assert.equal(d.isNearNonForestVegetation(p.x, p.z), false, '非森林区画に道路脇の草があります')
  assert.ok(clear(p.x, p.z, 0.45) && d.isRoadsideGrassClearOfFixtures(p.station, p.side, p.edge))
  const kind = d.getVegetationKind(p.x, p.z)
  assert.ok(kind === null || kind === 'F' || kind === 'C')
  const ground = d.getTerrainHeight(p.x, p.z, points, index)
  const half = d.getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2
  minEdge = Math.min(minEdge, ground.distanceToRoad - half)
  assert.ok(ground.distanceToRoad > half + Math.max(0.55, bladeRadius * p.scale), '葉が道路面へ入っています')
  if (p.edge <= d.WORLD_CONFIG.terrainRoadCutMargin) shoulder++
  const expected = d.getTerrainPlacementHeight(p.x, p.z, points, index, ground)
  assert.ok(Math.abs(p.y + 0.015 - expected) < 1e-6, '草の根が路肩に接地していません')
}
assert.ok(shoulder > 10000)
assert.equal(d.createRoadsideGrass(points, index, () => false).length, 0)
// 省メモリ版は同じ配置候補を使い、根位置を保ったまま属性を圧縮する。
const reduced = d.createRoadsideGrass(points, index, clear, true)
const fullPositions = new Set(plants.map(p => `${p.x}:${p.z}:${p.y}`))
assert.ok(reduced.length > 12000 && reduced.length < plants.length / 2)
for (const p of reduced) {
  assert.ok(fullPositions.has(`${p.x}:${p.z}:${p.y}`))
  const [yaw, scale, height, shade] = d.packRoadsideGrassVariation(p)
  assert.ok(Math.abs(yaw / 255 * Math.PI * 2 - p.yaw) < 0.013)
  assert.ok(Math.abs(0.82 + scale / 255 * 0.42 - p.scale) < 0.001)
  assert.ok(Math.abs(0.75 + height / 255 * 0.5 - p.heightScale) < 0.001)
  assert.ok(Math.abs(0.78 + shade / 255 * 0.22 - p.shade) < 0.001)
}
const slopeAt = d.createRoadsideGrassSlopeSampler(points, index)
const mobile = d.createMobileRoadsideGrassCells(reduced, slopeAt)
let instances = 0, bytes = 0
for (const { geometry, bounds } of mobile.cells) {
  const position = geometry.getAttribute('grassPosition'), variation = geometry.getAttribute('grassVariation')
  const slope = geometry.getAttribute('grassSlope')
  assert.ok(position.isInstancedBufferAttribute && variation.isInstancedBufferAttribute && variation.normalized)
  assert.ok(slope.isInstancedBufferAttribute && slope.normalized && slope.count === position.count)
  assert.equal(geometry.instanceCount, position.count)
  instances += position.count; bytes += position.array.byteLength + variation.array.byteLength + slope.array.byteLength
  for (let i = 0; i < position.count; i++) {
    assert.ok(position.getX(i) >= bounds.min.x && position.getX(i) <= bounds.max.x
      && position.getY(i) >= bounds.min.y && position.getY(i) <= bounds.max.y
      && position.getZ(i) >= bounds.min.z && position.getZ(i) <= bounds.max.z)
  }
}
assert.equal(instances, reduced.length)
assert.equal(bytes, instances * 18)
assert.ok(bytes < 450000, '省メモリ版の草の属性予算を超えています')
// 斜面上で根の位置を再現し、勾配補正による浮きの減少を確認する。
const mobileVertices = mobile.base.getAttribute('position')
let oldFloating = 0, correctedFloating = 0, rootSamples = 0
for (let n = 0; n < reduced.length; n += 97) {
  const plant = reduced[n], slope = d.packRoadsideGrassSlope(slopeAt(plant.x, plant.z)).map(v => v / 255 * 8 - 4)
  const c = Math.cos(plant.yaw), s = Math.sin(plant.yaw)
  for (let i = 0; i < mobileVertices.count; i += 3) for (let j = 0; j < 2; j++) {
    const x0 = mobileVertices.getX(i + j) * plant.scale, z0 = mobileVertices.getZ(i + j) * plant.scale
    const dx = c * x0 + s * z0, dz = -s * x0 + c * z0
    const x = plant.x + dx, z = plant.z + dz
    const ground = d.getTerrainHeight(x, z, points, index)
    const surface = d.getTerrainPlacementHeight(x, z, points, index, ground)
    const root = plant.y + mobileVertices.getY(i + j) * plant.scale * plant.heightScale
    oldFloating += Number(root - surface > 0.05)
    correctedFloating += Number(root + dx * slope[0] + dz * slope[1] - surface > 0.05)
    rootSamples++
  }
}
assert.ok(rootSamples > 1000 && correctedFloating < oldFloating / 2,
  `斜面補正が不足しています ${oldFloating}→${correctedFloating} / ${rootSamples}`)
const grassMaterial = d.createMobileRoadsideGrassMaterial()
const batches = d.createMobileRoadsideGrassBatches(mobile.cells, grassMaterial)
assert.throws(() => d.createMobileRoadsideGrassBatches(mobile.cells, grassMaterial, 0), RangeError)
assert.equal(batches.reduce((n, batch) => n + batch.cells.length, 0), mobile.cells.length)
assert.ok(batches.length < mobile.cells.length / 2, '大区画にまとめられていません')
for (const batch of batches) {
  batch.group.position.set(2, 3, 4)
  batch.group.updateMatrix()
  batch.group.updateMatrixWorld(true)
  for (const { mesh, bounds } of batch.cells) {
    assert.ok(batch.bounds.containsBox(bounds))
    assert.equal(mesh.matrixWorld.elements[12], 2)
    assert.equal(mesh.matrixWorld.elements[13], 3)
    assert.equal(mesh.matrixWorld.elements[14], 4)
  }
  batch.restore()
}
let visited = 0, views = 0
for (let i = 0; i < reduced.length; i += 211) {
  const camera = reduced[i]
  visited += batches.length
  for (const batch of batches) {
    const visible = batch.bounds.distanceToPoint(camera) <= 60
    if (visible) visited += batch.cells.length
    else assert.ok(batch.cells.every(({ bounds }) => bounds.distanceToPoint(camera) > 60))
  }
  views++
}
assert.ok(visited / views < mobile.cells.length * 0.75, '草の描画探索が十分に減っていません')
const shader = { vertexShader: '#include <common>\n#include <color_vertex>\n#include <beginnormal_vertex>\n#include <begin_vertex>' }
grassMaterial.onBeforeCompile(shader)
for (const term of ['grassPosition', 'grassVariation', 'grassSlope', 'grassRotation', 'modelMatrix[0].xyz', 'smoothstep(42.0, 54.0'])
  assert.ok(shader.vertexShader.includes(term))
grassMaterial.dispose(); mobile.cells.forEach(({ geometry }) => geometry.dispose()); mobile.base.dispose()
near.dispose(); far.dispose()
console.log(`道路脇の草検証成功: ${plants.length}株 / 路肩${shoulder}株 / 道路端余裕${minEdge.toFixed(2)}m / 75→9三角形 / 根の浮き${oldFloating}→${correctedFloating}点（${rootSamples}点）`)
