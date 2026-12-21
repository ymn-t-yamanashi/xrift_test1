import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

// 公開地表の照合位置を描画道路の中心線から出力する。
const bundle = await build({ stdin: {
  contents: `export { getRoadRenderPointAtDistance, ROAD_RENDER_POINTS } from './roadGeometry'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const road = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const end = road.ROAD_RENDER_POINTS.at(-1).distanceMeters
const phase = Number(process.argv[2] ?? 0)
if (![0, 0.5].includes(phase)) throw new Error('開始位置には0mまたは0.5mを指定してください')
for (let s = phase; s < end; s += 1) {
  const { x, z } = road.getRoadRenderPointAtDistance(s)
  process.stdout.write(JSON.stringify([s, x, z]) + '\n')
}
const { x, z } = road.getRoadRenderPointAtDistance(end)
process.stdout.write(JSON.stringify([end, x, z]) + '\n')
