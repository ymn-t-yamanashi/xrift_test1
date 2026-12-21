import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const load = async previous => {
  const bundle = await build({
    stdin: {
      contents: `export * from './terrainHeight'; export * from './shizuokaCrossSectionTerrain';
        export * from './roadGeometry'; export * from './routeSpatialIndex';
        export { ROAD_CENTERLINE_POINTS } from './route'`,
      resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
    },
    bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: previous ? [{ name: 'previous-weight', setup(builder) {
      builder.onLoad({ filter: /[/\\]shizuokaCrossSectionTerrain\.ts$/ }, async ({ path }) => {
        let source = await readFile(path, 'utf8')
        const start = source.indexOf('  if (station < 0 || station >= 6620')
        const end = source.indexOf('  if (station > 5550', start)
        assert.ok(start >= 0 && end > start, '比較用の重みが見つかりません')
        source = source.slice(0, start)
          + '  if (station < 0 || station >= 6000 || distance < 6 || distance > 40) return 0\n'
          + '  let along = 1 - smooth((station - 5900) / 100)\n' + source.slice(end)
        return { contents: source, loader: 'ts' }
      })
    } }] : [],
  })
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
}
const [old, current] = await Promise.all([load(true), load(false)])
const points = current.ROAD_RENDER_POINTS, raw = current.ROAD_CENTERLINE_POINTS
const index = current.createRouteSegmentIndex(points)
const position = (s, offset) => {
  const p = current.getRoadRenderPointAtDistance(s, raw)
  const a = current.getRoadRenderPointAtDistance(s - 0.5, raw)
  const b = current.getRoadRenderPointAtDistance(s + 0.5, raw)
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  return [p.x - offset * (b.z - a.z) / length, p.z + offset * (b.x - a.x) / length]
}
const lines = (await readFile(new URL('../docs/data/shizuoka-cross-section-check.csv', import.meta.url), 'utf8')).trim().split('\n')
const offsets = lines.shift().split(',').slice(1).map(Number)
const stats = new Map()
let protectedCount = 0
for (const line of lines) {
  const [s, ...heights] = line.split(',').map(v => v === '' ? null : Number(v))
  if (s < 6300 || s > 6650) continue
  for (const side of [-1, 1]) {
    let previous = null
    const entries = offsets.map((o, i) => [o, heights[i]]).filter(([o]) => Math.sign(o) === side)
      .sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))
    for (const [offset, height] of entries) {
      if (height === null) { previous = null; continue }
      const [x, z] = position(s, offset)
      const base = current.getBaseTerrainHeight(x, z, points, index)
      if (Math.abs(base.distanceMeters - s) > 4 || Math.sign(base.signedLateralDistance) !== side) {
        previous = null; continue
      }
      const before = old.getTerrainHeight(x, z, points, index).height
      const after = current.getTerrainHeight(x, z, points, index).height
      if (s < 6370 || s > 6625) {
        assert.ok(Math.abs(after - before) < 1e-8, '保護区間の地形が変わっています')
        protectedCount++
      }
      if (previous && s >= 6380 && s < 6620) {
        const observed = (height - previous.height) / 100
        for (const key of ['全体', String(side), `${Math.abs(previous.offset)}–${Math.abs(offset)}`]) {
          const stat = stats.get(key) ?? [0, 0, 0]
          stat[0] += (before - previous.before - observed) ** 2
          stat[1] += (after - previous.after - observed) ** 2
          stat[2]++
          stats.set(key, stat)
        }
      }
      previous = { offset, height, before, after }
    }
  }
}
assert.ok(protectedCount > 100)
for (const station of [6000, 6200, 6380, 6620, 6630, 6900]) {
  assert.equal(current.getShizuokaCrossSectionWeight(station, 15, 4), 0)
}
for (const station of [6400, 6500, 6580]) {
  assert.equal(current.getShizuokaCrossSectionWeight(station, 6, 4), 0)
  assert.ok(current.getShizuokaCrossSectionWeight(station, 15, 4) > 0)
}
for (const [key, [before, after, count]] of stats) {
  const a = Math.sqrt(before / count), b = Math.sqrt(after / count)
  if (key === '全体') assert.ok(count > 200 && b < a * 0.85, '横断高差が改善していません')
  console.log(`${key} / ${count}区間 / RMSE ${a.toFixed(3)}→${b.toFixed(3)}m`)
}
