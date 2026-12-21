import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

// オルソ照合には描画道路と同じ中心・横断方向を使う。
const bundle = await build({ stdin: {
  contents: "export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', write: false })
const road = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const rows = []
for (let station = 10; station < 6950; station += 2.5) {
  if (station >= 5650 && station <= 5780 || station >= 6600) continue
  const point = road.getRoadRenderPointAtDistance(station)
  const normal = road.getRoadCorridorNormalAtDistance(road.ROAD_RENDER_POINTS, station)
  rows.push([station, point.x, point.z, normal.x, normal.z])
}
process.stdout.write(JSON.stringify(rows))
