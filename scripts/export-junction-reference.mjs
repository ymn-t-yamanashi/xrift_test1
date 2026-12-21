import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export { ROAD_RENDER_POINTS, getRouteMiterNormal, getRoadCorridorNormalAtDistance } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance } from './constants'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const rows = []
const from = Number(process.argv[2] ?? 1100), to = Number(process.argv[3] ?? 1300)
if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) throw Error('駅程範囲が不正です')
for (let i = 1; i < d.ROAD_RENDER_POINTS.length - 1; i++) {
  const p = d.ROAD_RENDER_POINTS[i]
  if (p.distanceMeters < from || p.distanceMeters > to) continue
  const n = process.argv[4] === '--corridor'
    ? d.getRoadCorridorNormalAtDistance(d.ROAD_RENDER_POINTS, p.distanceMeters)
    : d.getRouteMiterNormal(d.ROAD_RENDER_POINTS, i)
  rows.push([p.distanceMeters, p.x, p.z, n.x, n.z, d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2])
}
console.log(JSON.stringify(rows))
