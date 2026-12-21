import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

// LP格子の抽出位置に、描画道路と同じ中心線と横断方向を使う。
const bundle = await build({ stdin: {
  contents: `export { getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance, ROAD_RENDER_POINTS } from './roadGeometry'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const road = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const end = road.ROAD_RENDER_POINTS.at(-1).distanceMeters
const phase = Number(process.argv[2] ?? 0)
if (![0, 2.5].includes(phase)) throw Error('断面の開始位置は0mまたは2.5mです')
for (let station = phase; station < end; station += 5) {
  const { x, z } = road.getRoadRenderPointAtDistance(station)
  const normal = road.getRoadCorridorNormalAtDistance(road.ROAD_RENDER_POINTS, station)
  process.stdout.write(JSON.stringify([station, x, z, normal.x, normal.z]) + '\n')
}
