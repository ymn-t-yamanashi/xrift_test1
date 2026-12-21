import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

// 公開画像の照合位置に描画中心と横断方向を使う。
const phase = Number(process.argv[2] ?? 0.1)
if (!(phase >= 0 && phase < 0.2)) throw new Error('標本の開始位置は0〜0.2m未満です')
const bundle = await build({ stdin: {
  contents: "export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance, getRoadCorridorNormalAtDistance } from './roadGeometry'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', write: false })
const road = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const rows = []
for (let i = 0; i < 2750; i++) {
  const station = 1750 + phase + i * 0.2
  const p = road.getRoadRenderPointAtDistance(station)
  const n = road.getRoadCorridorNormalAtDistance(road.ROAD_RENDER_POINTS, station)
  rows.push([station, p.x, p.z, n.x, n.z])
}
process.stdout.write(JSON.stringify(rows))
