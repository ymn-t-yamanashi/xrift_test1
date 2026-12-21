import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export { getRoadRenderPointAtDistance, ROAD_RENDER_POINTS } from './roadGeometry'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const road = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const end = road.ROAD_RENDER_POINTS.at(-1).distanceMeters
const start = Math.ceil(end - 125.531)
for (let s = start; s < end; s += 0.5) {
  const { x, z } = road.getRoadRenderPointAtDistance(s)
  process.stdout.write(JSON.stringify([s, x, z]) + '\n')
}
const { x, z } = road.getRoadRenderPointAtDistance(end)
process.stdout.write(JSON.stringify([end, x, z]) + '\n')
