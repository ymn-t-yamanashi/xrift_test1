import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './terrainHeight'; export * from './shizuokaCrossSectionTerrain';
    export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry';
    export { ROAD_CENTERLINE_POINTS } from './route'; export * from './routeSpatialIndex';
    export { getRoadSurfaceWidthAtDistance } from './constants'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
// 従来の元中心線基準の横断補間を再現し、描画位置の格子を使う変更と比較する。
const previousBundle = await build({ stdin: {
  contents: "export { getTerrainHeight } from './terrainHeight'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false, plugins: [{
  name: 'previous-cross-section',
  setup(builder) {
    builder.onLoad({ filter: /[/\\]terrainHeight\.ts$/ }, async ({ path }) => {
      const source = await readFile(path, 'utf8')
      const start = source.indexOf('  // 描画位置の2m格子')
      const end = source.indexOf('  const anchor = a.height', start)
      assert.ok(start >= 0 && end > start, '比較用の補正箇所が見つかりません')
      const previous = source.slice(0, start) + source.slice(end)
      const current = 'const ground = getNearRoadGroundHeight(x, z, points,\n    getStartGroundHeight(x, z, points, getTerrainHeightWithCrossSection(x, z, points, index)))'
      assert.ok(previous.includes(current), '比較用の路外補正箇所が見つかりません')
      return { contents: previous.replace(current,
        'const ground = getStartGroundHeight(x, z, points, getTerrainHeightWithCrossSection(x, z, points, index))'), loader: 'ts' }
    })
  },
}] })
const previousTerrain = await import('data:text/javascript;base64,' + Buffer.from(previousBundle.outputFiles[0].contents).toString('base64'))
// 既存の横断補正単体を検査し、新しい路外補正は専用の検証で扱う。
const crossBundle = await build({ stdin: {
  contents: "export { getTerrainHeight } from './terrainHeight'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false, plugins: [{
  name: 'cross-section-only', setup(builder) {
    builder.onLoad({ filter: /[/\\]terrainHeight\.ts$/ }, async ({ path }) => {
      const source = await readFile(path, 'utf8')
      const current = 'const ground = getNearRoadGroundHeight(x, z, points,\n    getStartGroundHeight(x, z, points, getTerrainHeightWithCrossSection(x, z, points, index)))'
      assert.ok(source.includes(current))
      return { contents: source.replace(current,
        'const ground = getStartGroundHeight(x, z, points, getTerrainHeightWithCrossSection(x, z, points, index))'), loader: 'ts' }
    })
  },
}] })
const crossTerrain = await import('data:text/javascript;base64,' + Buffer.from(crossBundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const raw = d.ROAD_CENTERLINE_POINTS, end = raw.at(-1).distanceMeters
// 抽出時と同じ原中心線の横断位置を使い、別駅程・別横位置のLP値で照合する。
const position = (s, offset) => {
  const p = d.getRoadRenderPointAtDistance(s, raw)
  const a = d.getRoadRenderPointAtDistance(Math.max(0, s - 0.5), raw)
  const b = d.getRoadRenderPointAtDistance(Math.min(end, s + 0.5), raw)
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  return { x: p.x - offset * (b.z - a.z) / length, z: p.z + offset * (b.x - a.x) / length }
}
const csv = await readFile(new URL('../docs/data/shizuoka-cross-section-check.csv', import.meta.url), 'utf8')
const lines = csv.trim().split('\n'), offsets = lines.shift().split(',').slice(1).map(Number)
const stats = new Map()
for (const line of lines) {
  const fields = line.split(','), station = Number(fields[0])
  const heights = fields.slice(1).map(v => v === '' ? null : Number(v) / 100)
  for (const side of [-1, 1]) {
    let previous = null
    const order = offsets.map((o, i) => [o, heights[i]]).filter(([o]) => Math.sign(o) === side)
      .sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))
    for (const [offset, measured] of order) {
      if (measured === null) { previous = null; continue }
      const { x, z } = position(station, offset), q = d.getNearestRouteProjection(x, z, points, index)
      // 専用地形と折返しの別道路を除き、補正対象の横断を比較する。
      if (station < 25 || station >= 5900 || (station > 5500 && station < 5900)
        || Math.abs(q.nearestDistanceMeters - station) > 4 || Math.sign(q.signedLateralDistance) !== side
        || [[3160, 3250], [4180, 4250]].some(([a, b]) => station > a - 45 && station < b + 45)) {
        previous = null; continue
      }
      const base = d.getBaseTerrainHeight(x, z, points, index).height
      const current = crossTerrain.getTerrainHeight(x, z, points, index).height
      const old = previousTerrain.getTerrainHeight(x, z, points, index).height
      if (previous) {
        const key = Math.abs(previous.offset) + '–' + Math.abs(offset)
        const stat = stats.get(key) ?? { before: 0, old: 0, after: 0, count: 0 }
        const observed = measured - previous.measured
        stat.before += (base - previous.base - observed) ** 2
        stat.old += (old - previous.old - observed) ** 2
        stat.after += (current - previous.current - observed) ** 2
        stat.count++
        stats.set(key, stat)
      }
      previous = { offset, measured, base, old, current }
    }
  }
}
let count = 0
for (const [key, stat] of stats) {
  const before = Math.sqrt(stat.before / stat.count), old = Math.sqrt(stat.old / stat.count), after = Math.sqrt(stat.after / stat.count)
  assert.ok(stat.count > 1000 && after < before * 0.9, key + 'mの横断高差が改善していません')
  assert.ok(after < old * 0.9, key + 'mの描画位置に沿う横断補正が改善していません')
  count += stat.count
  console.log(key + 'm 横断高差RMSE 従来 ' + old.toFixed(2) + '→' + after.toFixed(2) + 'm')
}
assert.equal(stats.size, 4)
assert.ok(count > 7000)
for (const s of [0, 1000, 3200, 4200, 5700, 6100, 6600]) {
  const half = d.getRoadSurfaceWidthAtDistance(s) / 2
  assert.equal(d.getShizuokaCrossSectionWeight(s, half + 2, half), 0)
}
for (const s of [3200, 4200, 5700, 6100, 6380, 6620]) assert.equal(d.getShizuokaCrossSectionWeight(s, 15, 4), 0)
console.log('独立したLP横断照合 ' + count + '区間 / 道路・擁壁・隧道・山頂を保護')
