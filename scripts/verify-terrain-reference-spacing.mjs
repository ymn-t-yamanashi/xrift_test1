import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const buildOptions = { stdin: {
  contents: `export * from './terrainReferenceHeight'; export * from './routeSpatialIndex';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export { getTerrainPlacementGrid } from './terrainPlacement';
    export { getRoadSurfaceWidthAtDistance } from './constants'; export { createTerrainGeometry } from './terrainGeometry'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false }
const bundle = await build(buildOptions)
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points), grid = d.getTerrainPlacementGrid(points)
const samples = []
for (let i = 0; i < 18000; i++) {
  const x = grid.minX + (i * 0.61803398875 % 1) * grid.cellsX * grid.stepX
  const z = grid.minZ + (i * 0.41421356237 % 1) * grid.cellsZ * grid.stepZ
  const q = d.getNearestRouteProjection(x, z, points, index)
  samples.push([x, z, points, q.nearestHeight, q.nearestDistance, d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2])
}
let maximum = 0, squared = 0, far = 0, protectedCount = 0
for (const args of samples) {
  const fine = d.getTerrainReferenceHeightAtSpacing(...args, 5), current = d.getTerrainReferenceHeight(...args)
  if (args[4] <= 120) { assert.equal(current, fine, '道路付近の地形が変わっています'); protectedCount++ }
  else { const error = Math.abs(current - fine); maximum = Math.max(maximum, error); squared += error ** 2; far++ }
}
assert.ok(protectedCount > 1000 && far > 10000 && maximum < 0.8, `遠方地形の差が大きすぎます ${maximum}`)
if (process.argv.includes('--exhaustive')) {
  let gridMax = 0, gridCount = 0
  for (let row = 0; row <= grid.cellsZ; row++) for (let col = 0; col <= grid.cellsX; col++) {
    const x = grid.minX + col * grid.stepX, z = grid.minZ + row * grid.stepZ
    const q = d.getNearestRouteProjection(x, z, points, index)
    if (q.nearestDistance <= 120) continue
    const args = [x, z, points, q.nearestHeight, q.nearestDistance, d.getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2]
    gridMax = Math.max(gridMax, Math.abs(d.getTerrainReferenceHeight(...args) - d.getTerrainReferenceHeightAtSpacing(...args, 5)))
    gridCount++
  }
  assert.ok(gridMax < 1, `格子の遠方地形差が大きすぎます ${gridMax}`)
  console.log(`全格子の遠方${gridCount}点 / 最大差${gridMax.toFixed(3)}m`)
}
// 切替境界の左右で同じ座標・道路高を使い、補間の連続性を検査する。
for (const args of samples.slice(0, 30)) for (const boundary of [120, 200]) {
  const before = [...args], after = [...args]
  before[4] = boundary - 0.0001; after[4] = boundary + 0.0001
  assert.ok(Math.abs(d.getTerrainReferenceHeight(...before) - d.getTerrainReferenceHeight(...after)) < 0.01)
}
console.log(`地形基準高 ${protectedCount}点を保持 / 遠方${far}点の最大差${maximum.toFixed(3)}m・RMS${Math.sqrt(squared / far).toFixed(3)}m`)
if (process.argv.includes('--benchmark')) {
  const time = fn => { const t = performance.now(); let sum = 0; for (const args of samples) sum += fn(args); return [performance.now() - t, sum] }
  const fine = time(args => d.getTerrainReferenceHeightAtSpacing(...args, 5))
  const current = time(args => d.getTerrainReferenceHeight(...args))
  const baselineBundle = await build({ ...buildOptions, plugins: [{ name: 'fine-reference', setup(builder) {
    builder.onLoad({ filter: /terrainReferenceHeight\.ts$/ }, async ({ path }) => {
      const source = await readFile(path, 'utf8')
      const split = source.indexOf('export const getTerrainReferenceHeight = (')
      assert.ok(split > 0)
      return { contents: source.slice(0, split) + `export const getTerrainReferenceHeight = (
        x: number, z: number, points: readonly RouteSegmentPoint[], nearestHeight: number,
        nearestDistance: number, roadHalfWidth: number,
      ) => getTerrainReferenceHeightAtSpacing(x, z, points, nearestHeight, nearestDistance, roadHalfWidth, 5)`, loader: 'ts' }
    })
  } }] })
  const baseline = await import('data:text/javascript;base64,' + Buffer.from(baselineBundle.outputFiles[0].contents).toString('base64'))
  const geometryTime = module => {
    const t = performance.now(), terrain = module.createTerrainGeometry(module.ROAD_RENDER_POINTS)
    const elapsed = performance.now() - t
    terrain.terrain.dispose(); terrain.drainage.dispose()
    return elapsed
  }
  const times = [[], []]
  for (let i = 0; i < 3; i++) {
    for (const n of (i % 2 ? [1, 0] : [0, 1])) times[n].push(geometryTime(n ? d : baseline))
  }
  const median = values => values.sort((a, b) => a - b)[1].toFixed(0)
  console.log(`基準高計算 5m標本${fine[0].toFixed(0)}ms・距離別${current[0].toFixed(0)}ms / 地形生成中央値 5m標本${median(times[0])}ms・距離別${median(times[1])}ms`)
}
