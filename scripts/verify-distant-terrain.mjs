import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const options = {
  stdin: {
    contents: `export * from './terrainHeight'; export * from './distantTerrain';
      export * from './shizuokaTerrain'; export * from './shizuokaRoadProfile';
      export * from './routeSpatialIndex'; export { ROAD_RENDER_POINTS } from './roadGeometry';
      export { getTerrainPlacementGrid, getClippedTerrainSurfaceHeight } from './terrainPlacement';
      export { getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry';
      export { getNearestRouteProjection } from './routeSpatialIndex'; export { SHIZUOKA_TERRAIN_GRID } from './shizuokaTerrainData'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
}
const load = async options => {
  const b = await build(options)
  return import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].contents).toString('base64'))
}
const current = await load(options)
const previous = await load({ ...options, plugins: [{ name: 'previous-terrain', setup(builder) {
  builder.onLoad({ filter: /terrainHeight\.ts$/ }, async ({ path }) => {
    const source = await readFile(path, 'utf8')
    assert.ok(source.includes('  height = getDistantTerrainHeight(x, z, points, nearestDistance, height)'))
    return { contents: source.replace('  height = getDistantTerrainHeight(x, z, points, nearestDistance, height)', ''), loader: 'ts' }
  })
} }] })
const previousTransition = await load({ ...options, plugins: [{ name: 'previous-transition', setup(builder) {
  builder.onLoad({ filter: /distantTerrain\.ts$/ }, async ({ path }) => {
    const source = await readFile(path, 'utf8')
    assert.ok(source.includes('DISTANT_TERRAIN_START_METERS = 80') && source.includes('DISTANT_TERRAIN_FULL_METERS = 200'))
    return { contents: source.replace('DISTANT_TERRAIN_START_METERS = 80', 'DISTANT_TERRAIN_START_METERS = 120')
      .replace('DISTANT_TERRAIN_FULL_METERS = 200', 'DISTANT_TERRAIN_FULL_METERS = 240'), loader: 'ts' }
  })
} }] })
const points = current.ROAD_RENDER_POINTS, oldPoints = previous.ROAD_RENDER_POINTS
const index = current.createRouteSegmentIndex(points), oldIndex = previous.createRouteSegmentIndex(oldPoints)
const grid = current.getTerrainPlacementGrid(points), sourceGrid = current.SHIZUOKA_TERRAIN_GRID
const datum = current.SHIZUOKA_ROAD_ELEVATION_DATUM
const start = points[0], end = points.at(-1), dx = end.x - start.x, dz = end.z - start.z
let protectedCount = 0, transitionCount = 0, farCount = 0, oldSquared = 0, newSquared = 0
let maxAddedSlope = 0, maxChange = 0, maxFarError = 0, worst = null
const sample = (x, z) => {
  const a = current.getTerrainHeight(x, z, points, index)
  const b = previous.getTerrainHeight(x, z, oldPoints, oldIndex)
  const ground = current.getShizuokaGroundHeight(x, z)
  assert.ok(ground !== null, '公開地表の欠損があります')
  const progress = Math.max(0, Math.min(1, ((x - start.x) * dx + (z - start.z) * dz) / (dx * dx + dz * dz)))
  const target = ground - datum.originMeters + datum.endCorrectionMeters * progress
  return { a, b, target }
}
for (let i = 0; i < 18000; i++) {
  const x = grid.minX + (i * 0.61803398875 % 1) * grid.cellsX * grid.stepX
  const z = grid.minZ + (i * 0.41421356237 % 1) * grid.cellsZ * grid.stepZ
  const { a, b, target } = sample(x, z)
  const change = Math.abs(a.height - b.height)
  maxChange = Math.max(maxChange, change)
  if (a.distanceToRoad <= current.DISTANT_TERRAIN_START_METERS) {
    assert.equal(a.height, b.height, '道路周辺の地形が変わっています')
    protectedCount++
  } else {
    const oldError = Math.abs(b.height - target), newError = Math.abs(a.height - target)
    assert.ok(newError <= oldError + 1e-8, '公開地表から遠ざかっています')
    if (a.distanceToRoad >= current.DISTANT_TERRAIN_FULL_METERS && x >= sourceGrid.minX + 30 && z >= sourceGrid.minZ + 30
      && x <= sourceGrid.minX + (sourceGrid.width - 1) * sourceGrid.step - 30
      && z <= sourceGrid.minZ + (sourceGrid.height - 1) * sourceGrid.step - 30) {
      maxFarError = Math.max(maxFarError, newError)
      oldSquared += oldError ** 2; newSquared += newError ** 2; farCount++
    } else {
      const neighbor = sample(x + 5, z)
      const slope = Math.abs((neighbor.a.height - neighbor.b.height) - (a.height - b.height)) / 5
      if (slope > maxAddedSlope) { maxAddedSlope = slope; worst = { x, z, distance: a.distanceToRoad, slope } }
      transitionCount++
    }
  }
}
assert.ok(protectedCount > 1000 && transitionCount > 1000 && farCount > 5000)
assert.ok(maxFarError < 1e-8 && Math.sqrt(oldSquared / farCount) > 5)
assert.ok(maxAddedSlope < 0.6, '接続部の勾配変化が大きすぎます ' + JSON.stringify(worst))
console.log(`道路周辺${protectedCount}点保持 / 遠方${farCount}点の公開地表との差RMS ${Math.sqrt(oldSquared / farCount).toFixed(2)}→${Math.sqrt(newSquared / farCount).toFixed(2)}m / 最大変化${maxChange.toFixed(2)}m / 接続部の勾配変化最大${maxAddedSlope.toFixed(3)}`)

// 道路から離れた実際の描画三角形でも、従来の接続距離と照合する。
const priorPoints = previousTransition.ROAD_RENDER_POINTS
const priorIndex = previousTransition.createRouteSegmentIndex(priorPoints)
const bands = new Map()
let maxTransitionSlope = 0
for (let station = 10; station < 6970; station += 20) {
  const p = current.getRoadRenderPointAtDistance(station, points)
  const n = current.getRoadCorridorNormalAtDistance(points, station)
  for (const offset of [-200, -160, -120, -100, 100, 120, 160, 200]) {
    const x = p.x + n.x * offset, z = p.z + n.z * offset
    const q = current.getNearestRouteProjection(x, z, points, index)
    const ground = current.getShizuokaGroundHeight(x, z)
    if (Math.abs(q.nearestDistanceMeters - station) > 4 || ground === null) continue
    const a = current.getClippedTerrainSurfaceHeight(x, z, points, index)
    const b = previousTransition.getClippedTerrainSurfaceHeight(x, z, priorPoints, priorIndex)
    if (a === null || b === null) continue
    const progress = Math.max(0, Math.min(1, ((x - start.x) * dx + (z - start.z) * dz) / (dx * dx + dz * dz)))
    const target = ground - datum.originMeters + datum.endCorrectionMeters * progress
    const key = Math.abs(offset), stat = bands.get(key) ?? [0, 0, 0]
    stat[0] += (b - target) ** 2; stat[1] += (a - target) ** 2; stat[2]++
    bands.set(key, stat)
    for (const [nx, nz] of [[x + 5, z], [x, z + 5]]) {
      const neighbor = current.getTerrainHeight(nx, nz, points, index).height
      const priorNeighbor = previousTransition.getTerrainHeight(nx, nz, priorPoints, priorIndex).height
      const here = current.getTerrainHeight(x, z, points, index).height
      const priorHere = previousTransition.getTerrainHeight(x, z, priorPoints, priorIndex).height
      maxTransitionSlope = Math.max(maxTransitionSlope, Math.abs((neighbor - priorNeighbor) - (here - priorHere)) / 5)
    }
  }
}
for (const [distance, [before, after, count]] of bands) {
  const a = Math.sqrt(before / count), b = Math.sqrt(after / count)
  assert.ok(count > 100 && b < a * (distance === 100 ? 0.98 : 0.9), `${distance}mの描画面が公開地表へ近づいていません`)
  console.log(`${distance}m / ${count}描画点 / 公開地表との差RMS ${a.toFixed(2)}→${b.toFixed(2)}m`)
}
assert.equal(bands.size, 4)
assert.ok(maxTransitionSlope < 0.4, `接続勾配の変化 ${maxTransitionSlope.toFixed(3)}`)
console.log(`従来との接続勾配差は最大${maxTransitionSlope.toFixed(3)}`)
