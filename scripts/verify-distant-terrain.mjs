import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const options = {
  stdin: {
    contents: `export * from './terrainHeight'; export * from './distantTerrain';
      export * from './shizuokaTerrain'; export * from './shizuokaRoadProfile';
      export * from './routeSpatialIndex'; export { ROAD_RENDER_POINTS } from './roadGeometry';
      export { getTerrainPlacementGrid } from './terrainPlacement'; export { SHIZUOKA_TERRAIN_GRID } from './shizuokaTerrainData'`,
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
  if (a.distanceToRoad <= 120) {
    assert.equal(a.height, b.height, '道路周辺の地形が変わっています')
    protectedCount++
  } else {
    const oldError = Math.abs(b.height - target), newError = Math.abs(a.height - target)
    assert.ok(newError <= oldError + 1e-8, '公開地表から遠ざかっています')
    if (a.distanceToRoad >= 240 && x >= sourceGrid.minX + 30 && z >= sourceGrid.minZ + 30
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
