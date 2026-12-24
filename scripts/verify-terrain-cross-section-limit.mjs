import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const load = async previous => {
  const bundle = await build({
    stdin: {
      contents: `export * from './terrainPlacement'; export * from './roadGeometry';
        export * from './routeSpatialIndex'; export * from './shizuokaTerrain';
        export * from './shizuokaCrossSectionTerrain'; export * from './constants'`,
      resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
    },
    bundle: true, platform: 'node', format: 'esm', write: false,
    plugins: [{ name: 'cross-section-limit', setup(builder) {
      builder.onLoad({ filter: /[/\\]terrainHeight\.ts$/ }, async ({ path }) => {
        let source = await readFile(path, 'utf8')
        const current = 'const ground = getNearRoadGroundHeight(x, z, points,\n    getStartGroundHeight(x, z, points, getTerrainHeightWithCrossSection(x, z, points, index)))'
        assert.ok(source.includes(current))
        source = source.replace(current, 'const ground = getStartGroundHeight(x, z, points, getTerrainHeightWithCrossSection(x, z, points, index))')
        if (!previous) return { contents: source, loader: 'ts' }
        const start = source.indexOf('  const ratio = Math.abs(difference) / limit')
        const end = source.indexOf('\n}', start)
        assert.ok(start >= 0 && end > start)
        return { contents: source.slice(0, start)
          + '  return { ...base, height: base.height + weight * limit * Math.tanh(difference / limit) }'
          + source.slice(end), loader: 'ts' }
      })
    } }],
  })
  return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
}
const current = await load(false), previous = await load(true)
const points = current.ROAD_RENDER_POINTS
const index = current.createRouteSegmentIndex(points)
const stats = new Map()
// 生成用の5m断面を避け、描画三角形上の横断高差を静岡県の2m格子と照合する。
for (let station = 12.5; station < 6500; station += 10) {
  const p = current.getRoadRenderPointAtDistance(station)
  const n = current.getRoadCorridorNormalAtDistance(points, station)
  for (const side of [-1, 1]) {
    const sample = offset => {
      const x = p.x + n.x * side * offset, z = p.z + n.z * side * offset
      const q = current.getNearestRouteProjection(x, z, points, index)
      if (Math.abs(q.nearestDistanceMeters - station) > 4 || Math.sign(q.signedLateralDistance) !== side) return null
      const ground = current.getShizuokaRoadsideGroundHeight(x, z)
      const before = previous.getClippedTerrainSurfaceHeight(x, z, points, index)
      const after = current.getClippedTerrainSurfaceHeight(x, z, points, index)
      return ground === null || before === null || after === null ? null : { ground, before, after }
    }
    const anchor = sample(8)
    if (!anchor) continue
    for (const offset of [12, 18]) {
      if (current.getShizuokaCrossSectionWeight(station, offset, current.getRoadSurfaceWidthAtDistance(station) / 2) < 0.95) continue
      const point = sample(offset)
      if (!point) continue
      const observed = point.ground - anchor.ground
      const stat = stats.get(offset) ?? [0, 0, 0, 0]
      const before = point.before - anchor.before - observed, after = point.after - anchor.after - observed
      stat[0] += before ** 2; stat[1] += after ** 2; stat[2]++; stat[3] = Math.max(stat[3], Math.abs(after))
      stats.set(offset, stat)
    }
  }
}
for (const [offset, [before, after, count, max]] of stats) {
  const a = Math.sqrt(before / count), b = Math.sqrt(after / count)
  assert.ok(count > 1000 && b < a * 0.95, '描画面の横断高差が改善していません')
  console.log(`${offset}m / ${count}点 / RMSE ${a.toFixed(3)}→${b.toFixed(3)}m / 最大差 ${max.toFixed(2)}m`)
}
assert.equal(stats.size, 2)
