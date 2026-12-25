import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const sourceDir = new URL('../nihondaira-world/src/', import.meta.url).pathname
const bundle = await build({ stdin: {
  contents: `
    export { createTerrainGeometry, createTerrainGeometryInSlices } from './terrainGeometry'
    export { createRoadOcclusion, createRoadOcclusionInSlices } from './mobileGraphics'
    export { splitSummitTerrainCollision, splitSummitTerrainCollisionInSlices } from './roadParkingCollision'
    export { getTerrainPlacementGrid } from './terrainPlacement'
    export { createSummitParkingSurface } from './summitParkingSurface'
    export { ROAD_RENDER_POINTS } from './roadGeometry'
    export { runIncrementalBuild } from './incrementalBuild'
    export { createInitialRouteWarmupSamples } from './routeWarmup'
    export { getRoutePointWindow, routeWindowContainsDistance, routeWindowOverlapsRange } from './routeStreaming'
    export { COURSE_START_DISTANCE_METERS, COURSE_END_DISTANCE_METERS, SPAWN_DISTANCE_METERS } from './route'
    export { BufferGeometry } from 'three'
  `,
  resolveDir: sourceDir,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const hashGeometry = (hash, geometry) => {
  if (!geometry) { hash.update('none'); return }
  for (const [name, attribute] of Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b))) {
    hash.update(name)
    hash.update(new Uint8Array(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength))
  }
  const index = geometry.getIndex()
  if (index) hash.update(new Uint8Array(index.array.buffer, index.array.byteOffset, index.array.byteLength))
}
const digestTerrain = async (terrain) => {
  const hash = await import('node:crypto').then(({ createHash }) => createHash('sha256'))
  for (const geometry of [terrain.terrain, terrain.drainage, terrain.distant, terrain.canopySurface, terrain.collisionSurface])
    hashGeometry(hash, geometry)
  return hash.digest('hex')
}
const disposeTerrain = (terrain) => {
  terrain.terrain.dispose(); terrain.drainage.dispose()
  terrain.distant?.dispose(); terrain.canopySurface?.dispose(); terrain.collisionSurface?.dispose()
}

const points = d.ROAD_RENDER_POINTS
const initialWindow = d.getRoutePointWindow(points, d.SPAWN_DISTANCE_METERS, 450)
const adjacentWindow = d.getRoutePointWindow(points, d.SPAWN_DISTANCE_METERS + 250, 450)
assert.ok(initialWindow.points.length < points.length * 0.2, '初期区間が道路全体の20%未満に絞られていません')
assert.ok(d.routeWindowContainsDistance(initialWindow.points, d.SPAWN_DISTANCE_METERS), '開始地点が初期区間にありません')
assert.ok(!d.routeWindowContainsDistance(initialWindow.points, d.SPAWN_DISTANCE_METERS + 600), '未到達の遠方地点が初期区間に含まれます')
assert.ok(d.routeWindowOverlapsRange(adjacentWindow.points, initialWindow.startDistanceMeters, initialWindow.endDistanceMeters),
  '隣接する区間に切替用の重なりがありません')
const warmupSamples = d.createInitialRouteWarmupSamples(
  d.COURSE_START_DISTANCE_METERS, d.COURSE_END_DISTANCE_METERS, d.SPAWN_DISTANCE_METERS,
)
assert.ok(warmupSamples.length < 24, '初期描画のウォームアップが開始地点周辺に限定されていません')
assert.ok(warmupSamples.every(({ distanceMeters }) =>
  distanceMeters >= d.COURSE_START_DISTANCE_METERS && distanceMeters <= d.COURSE_END_DISTANCE_METERS
    && Math.abs(distanceMeters - d.SPAWN_DISTANCE_METERS) <= 300), 'ウォームアップが経路全域を参照しています')
assert.ok(warmupSamples.some(sample => sample.distanceMeters === d.SPAWN_DISTANCE_METERS && sample.eyeHeight === 1.65)
  && warmupSamples.some(sample => sample.distanceMeters === d.SPAWN_DISTANCE_METERS && sample.eyeHeight === 13.65),
  '開始地点の徒歩または飛行視点がウォームアップされません')
const priorRouteSampleCount = Math.ceil((d.COURSE_END_DISTANCE_METERS - d.COURSE_START_DISTANCE_METERS) / 50)
  + Math.ceil((d.COURSE_END_DISTANCE_METERS - d.COURSE_START_DISTANCE_METERS) / 100) + 4
assert.ok(warmupSamples.length < priorRouteSampleCount * 0.15, '遠方ウォームアップ数が十分に減っていません')

const syncTerrain = d.createTerrainGeometry(points, true, true)
const expectedTerrainHash = await digestTerrain(syncTerrain)
const parking = d.createSummitParkingSurface(points)
const expectedCollision = d.splitSummitTerrainCollision(
  syncTerrain.collisionSurface ?? syncTerrain.distant ?? syncTerrain.terrain, parking,
)
disposeTerrain(syncTerrain)

let sliceCount = 0
let maxSliceMs = 0
let maxStep = { durationMs: 0, stepIndex: -1 }
const slicedTerrain = await d.createTerrainGeometryInSlices(points, true, true, {
  maxSliceMs: 4,
  onSliceComplete: (durationMs) => { sliceCount += 1; maxSliceMs = Math.max(maxSliceMs, durationMs) },
  onStepComplete: (durationMs, stepIndex) => {
    if (durationMs > maxStep.durationMs) maxStep = { durationMs, stepIndex }
  },
})
assert.equal(await digestTerrain(slicedTerrain), expectedTerrainHash, '段階生成で地形データが変わりました')
assert.ok(sliceCount > 1, '地形生成がイベントループへ分割されていません')
const referenceNormals = new d.BufferGeometry()
referenceNormals.setAttribute('position', slicedTerrain.terrain.getAttribute('position'))
referenceNormals.setIndex(slicedTerrain.terrain.getIndex())
referenceNormals.computeVertexNormals()
assert.deepEqual(referenceNormals.getAttribute('normal').array, slicedTerrain.terrain.getAttribute('normal').array,
  '段階生成した法線がThree.jsの法線と一致しません')
referenceNormals.dispose()

const grid = d.getTerrainPlacementGrid(points)
const syncOcclusion = d.createRoadOcclusion(slicedTerrain.terrain, points, grid)
const slicedOcclusion = await d.createRoadOcclusionInSlices(slicedTerrain.terrain, points, grid, { maxSliceMs: 4 })
const cameras = [
  { x: 0, y: 10, z: 0 }, { x: -180, y: 80, z: -1600 }, { x: 320, y: 240, z: -3600 },
]
for (const camera of cameras) {
  const bounds = { min: { x: camera.x + 100, y: camera.y - 5, z: camera.z - 100 },
    max: { x: camera.x + 140, y: camera.y + 25, z: camera.z - 60 } }
  assert.equal(slicedOcclusion(camera, bounds), syncOcclusion(camera, bounds), '段階生成で道路遮蔽判定が変わりました')
}

let collisionSlices = 0
const slicedCollision = await d.splitSummitTerrainCollisionInSlices(
  slicedTerrain.collisionSurface ?? slicedTerrain.distant ?? slicedTerrain.terrain,
  parking, 12, { maxSliceMs: 4, onSliceComplete: () => { collisionSlices += 1 } },
)
for (const part of ['outside', 'patch']) {
  for (let arrayIndex = 0; arrayIndex < 2; arrayIndex++) {
    const expected = expectedCollision[part][arrayIndex]
    const actual = slicedCollision[part][arrayIndex]
    assert.equal(actual.length, expected.length, `${part} collision length`)
    assert.deepEqual(actual, expected, `${part} collision content`)
  }
}
assert.ok(collisionSlices > 1, '駐車場地形の衝突分割がイベントループへ分割されていません')

const controller = new AbortController()
function* cancellableSteps() { for (let index = 0; index < 100; index++) yield; return 100 }
await assert.rejects(d.runIncrementalBuild(cancellableSteps(), {
  maxSliceMs: 1e-9,
  signal: controller.signal,
  onSliceComplete: () => controller.abort(),
}), /中止しました/)

console.log(`段階地形生成検証成功: 同一データ / 遮蔽・衝突一致 / ${sliceCount}回分割 / 最大同期区間${maxSliceMs.toFixed(2)}ms / 最大処理${maxStep.durationMs.toFixed(2)}ms(step ${maxStep.stepIndex})`)
parking.surface.dispose(); parking.markings.dispose(); disposeTerrain(slicedTerrain)
