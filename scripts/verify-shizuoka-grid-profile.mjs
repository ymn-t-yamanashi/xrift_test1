import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export { ROAD_CENTERLINE_POINTS } from './route'
    export { getRouteProgress } from './routeProgress'
  ` }, bundle: true, platform: 'node', format: 'esm', write: false,
})
const { ROAD_CENTERLINE_POINTS: route, getRouteProgress } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const lines = readFileSync(new URL('../docs/data/shizuoka-lp-grid-profile.csv', import.meta.url), 'utf8').trim().split('\n')
assert.equal(lines.shift(), 'distance_m,world_x,world_z,mesh,lp_ground_m,grid_offset_m')
const samples = lines.map((line) => {
  const [station, x, z, mesh, ground, offset] = line.split(',')
  assert.match(mesh, /^\d{2}[A-Z]{2}\d{4}$/)
  assert.ok(ground !== '' && Number.isFinite(+ground) && +offset <= 0.354)
  return { station: +station, x: +x, z: +z, ground: +ground }
})
assert.equal(samples.length, 699)
const byStation = new Map(route.map((point) => [point.distanceMeters, point]))
for (const sample of samples) {
  const point = byStation.get(sample.station)
  assert.ok(point && Math.hypot(point.x - sample.x, point.z - sample.z) < 0.011, `${sample.station}m の中心線が変わっています`)
  sample.model = point.y
}
let maximumChangeError = 0, count = 0
for (let i = 0; i + 20 < samples.length; i++) {
  const a = samples[i], b = samples[i + 20]
  if (a.station < 5780 && b.station > 5650) continue
  const error = Math.abs((b.model - a.model) - (b.ground - a.ground))
  maximumChangeError = Math.max(maximumChangeError, error)
  count++
}
assert.ok(count > 600 && maximumChangeError < 1.5, `200m区間の高さ変化差 ${maximumChangeError.toFixed(3)}m`)
for (const distance of [0, 2280, 4320, 6640, 6980]) {
  const point = byStation.get(distance)
  const progress = getRouteProgress(point.x, point.z)
  assert.ok(Math.abs(progress.roadHeightFromStartMeters - (point.y - route[0].y)) < 0.05)
}
console.log(`公開LP地表照合成功: ${samples.length}地点 / 隧道外200m区間の高さ変化差最大 ${maximumChangeError.toFixed(3)}m`)
