import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export { ROAD_RENDER_POINTS, getRouteMiterNormal } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance } from './constants'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const rows = []
for (let i = 1; i < d.ROAD_RENDER_POINTS.length - 1; i++) {
  const p = d.ROAD_RENDER_POINTS[i]
  if (p.distanceMeters < 1100 || p.distanceMeters > 1300) continue
  const n = d.getRouteMiterNormal(d.ROAD_RENDER_POINTS, i)
  rows.push([p.distanceMeters, p.x, p.z, n.x, n.z, d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2])
}
console.log(JSON.stringify(rows))
