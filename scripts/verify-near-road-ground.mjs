import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const load = async previous => {
  const bundle = await build({
    stdin: {
      contents: `export { getShizuokaRoadsideGroundHeight } from './shizuokaTerrain';
        export * from './terrainHeight'; export * from './roadGeometry'; export * from './routeSpatialIndex';
        export { ROAD_CENTERLINE_POINTS } from './route'; export { getRoadSurfaceWidthAtDistance } from './constants'`,
      resolveDir: root + 'nihondaira-world/src',
    },
    bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: previous ? [{ name: 'previous-near-road-ground', setup(builder) {
      builder.onLoad({ filter: /[/\\]terrainHeight\.ts$/ }, async ({ path }) => {
        const source = await readFile(path, 'utf8')
        const current = 'const ground = getNearRoadGroundHeight(x, z, points,\n    getStartGroundHeight(x, z, points, getTerrainHeightWithCrossSection(x, z, points, index)))'
        assert.ok(source.includes(current), '比較用の補正箇所が見つかりません')
        return { contents: source.replace(current,
          'const ground = getStartGroundHeight(x, z, points, getTerrainHeightWithCrossSection(x, z, points, index))'), loader: 'ts' }
      })
    } }] : [],
  })
  return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
}
const [previous, current] = await Promise.all([load(true), load(false)])
const points = current.ROAD_RENDER_POINTS, index = current.getRouteSegmentIndex(points)
const position = (station, offset) => {
  const p = current.getRoadRenderPointAtDistance(station, points)
  const n = current.getRoadCorridorNormalAtDistance(points, station)
  return [p.x + n.x * offset, p.z + n.z * offset]
}
const height = (module, x, z) => module.getTerrainHeight(x, z, points, index).height
const stats = new Map()
for (let station = 50; station < 6500; station += 5) for (const side of [-1, 1]) {
  let last = null
  for (const distance of [7, 10, 15, 23, 34, 40, 48, 55, 65]) {
    const [x, z] = position(station, side * distance)
    const q = current.getNearestRouteProjection(x, z, points, index)
    const source = current.getShizuokaRoadsideGroundHeight(x, z)
    if (Math.abs(q.nearestDistanceMeters - station) > 4 || Math.sign(q.signedLateralDistance) !== side || source === null) {
      last = null; continue
    }
    const before = height(previous, x, z), after = height(current, x, z)
    if (last) {
      const key = last.distance + '–' + distance, stat = stats.get(key) ?? [0, 0, 0]
      stat[0] += (before - last.before - (source - last.source)) ** 2
      stat[1] += (after - last.after - (source - last.source)) ** 2
      stat[2]++
      stats.set(key, stat)
    }
    last = { distance, source, before, after }
  }
}
for (const [key, [before, after, count]] of stats) {
  // 路肩からの接続区間では滑らかな接合のため最大5%の差を許容する。
  const transition = key === '7–10' || key === '10–15'
  assert.ok(count > 1000 && after <= before * (transition ? 1.05 ** 2 : 1.001), key + 'mの横断高差が悪化しています')
  console.log(key + 'm / ' + count + '区間 / RMSE ' + Math.sqrt(before / count).toFixed(3)
    + '→' + Math.sqrt(after / count).toFixed(3) + 'm')
}
assert.ok(stats.size === 8 && stats.get('23–34')[1] < stats.get('23–34')[0] * 0.75)

// 生成格子とは位置をずらした県LP原典の横断標本でも照合する。
const lines = (await readFile(root + 'docs/data/shizuoka-cross-section-check.csv', 'utf8')).trim().split('\n')
const offsets = lines.shift().split(',').slice(1).map(Number)
const audit = new Map()
for (const line of lines) {
  const [station, ...values] = line.split(',').map(v => v === '' ? null : Number(v))
  if (station < 45 || station >= 6500) continue
  for (const side of [-1, 1]) {
    let last = null
    for (const [offset, source] of offsets.map((offset, i) => [offset, values[i]])
      .filter(([offset]) => Math.sign(offset) === side).sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))) {
      if (source === null) { last = null; continue }
      const p = current.getRoadRenderPointAtDistance(station, current.ROAD_CENTERLINE_POINTS)
      const a = current.getRoadRenderPointAtDistance(station - 0.5, current.ROAD_CENTERLINE_POINTS)
      const b = current.getRoadRenderPointAtDistance(station + 0.5, current.ROAD_CENTERLINE_POINTS)
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      const x = p.x - offset * (b.z - a.z) / length, z = p.z + offset * (b.x - a.x) / length
      const q = current.getNearestRouteProjection(x, z, points, index)
      if (Math.abs(q.nearestDistanceMeters - station) > 4 || Math.sign(q.signedLateralDistance) !== side) {
        last = null; continue
      }
      const before = height(previous, x, z), after = height(current, x, z)
      if (last) {
        const key = Math.abs(last.offset) + '–' + Math.abs(offset), stat = audit.get(key) ?? [0, 0, 0]
        stat[0] += (before - last.before - (source - last.source) / 100) ** 2
        stat[1] += (after - last.after - (source - last.source) / 100) ** 2
        stat[2]++
        audit.set(key, stat)
      }
      last = { offset, source, before, after }
    }
  }
}
for (const [key, [before, after, count]] of audit) {
  const transition = key === '7–10' || key === '10–15'
  assert.ok(count > 1000 && after <= before * (transition ? 1.05 ** 2 : 1.001), '原典照合 ' + key + 'm が悪化しています')
  console.log('原典 ' + key + 'm / ' + count + '区間 / RMSE ' + Math.sqrt(before / count).toFixed(3)
    + '→' + Math.sqrt(after / count).toFixed(3) + 'm')
}
assert.ok(audit.size === 4 && audit.get('23–34')[1] < audit.get('23–34')[0] * 0.75)
for (const station of [100, 1000, 3200, 4200, 5700, 6100, 6650]) for (const side of [-1, 1]) {
  const half = current.getRoadSurfaceWidthAtDistance(station) / 2
  for (const distance of station === 100 || station === 1000 ? [half * 0.8, half] : [half * 0.8, half, 15]) {
    const [x, z] = position(station, side * distance)
    const difference = height(current, x, z) - height(previous, x, z)
    const projection = current.getNearestRouteProjection(x, z, points, index)
    if (distance === 15 && Math.abs(projection.nearestDistanceMeters - station) > 4) continue
    assert.ok(Math.abs(difference) < 1e-7, `保護区間 ${station} / ${side * distance}m / 実投影 ${projection.nearestDistanceMeters}m / 差 ${difference}m`)
  }
}
