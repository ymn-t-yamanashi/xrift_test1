import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadGeometry'; export * from './summitRoadRange'
    export { getRoadSurfaceWidthAtDistance, ORANGE_CENTER_LINE_WIDTH_METERS } from './constants'
    export { hasOrangeCenterLineAt } from './roadMeshSampling'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS
const triangles = []
if (process.argv.includes('--crosswalk')) {
  let previous
  for (let s = 6618; s <= 6670.001; s += 0.1) {
    const p = d.getRoadRenderPointAtDistance(s), n = d.getRoadCorridorNormalAtDistance(points, s)
    const half = d.getRoadSurfaceWidthAtDistance(s) / 2
    const row = [-half, 0, half].map(offset => [p.x + n.x * offset, p.z + n.z * offset])
    if (previous) for (let j = 0; j < 2; j++) {
      triangles.push([previous[j], row[j], previous[j + 1]], [previous[j + 1], row[j], row[j + 1]])
    }
    previous = row
  }
  process.stdout.write(JSON.stringify(triangles))
} else {
const extended = process.argv.includes('--virtual-fence')
let previous
for (let i = 0; i < points.length; i++) {
  const p = points[i]
if (p.distanceMeters < (extended ? d.SUMMIT_ROAD_FROM - 5 : d.SUMMIT_ROAD_FROM) || p.distanceMeters > (extended ? d.SUMMIT_ROAD_TO + 5 : d.SUMMIT_ROAD_TO)) continue
  const n = d.getRoadCorridorNormal(points, i), half = d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
  const line = d.ORANGE_CENTER_LINE_WIDTH_METERS / 2
  const row = [half, line, 0, -line, -half].map(offset => [p.x + n.x * offset, p.z + n.z * offset])
  if (previous) for (let j = 0; j < 4; j++) {
    const material = (j === 1 || j === 2) && d.hasOrangeCenterLineAt(p.distanceMeters) ? 1 : 0
    triangles.push([material, previous[j], row[j], previous[j + 1]],
      [material, previous[j + 1], row[j], row[j + 1]])
  }
  previous = row
}
if (extended) {
  const endpoints = Object.fromEntries([-1, 1].map(side => [side, [d.SUMMIT_VIRTUAL_FENCE_FROM, d.SUMMIT_VIRTUAL_FENCE_TO].map(station => {
    const i = points.findIndex(p => Math.abs(p.distanceMeters - station) < 1e-7)
    if (i < 0) throw Error('仮想柵の接続断面がありません')
    const p = points[i], n = d.getRoadCorridorNormal(points, i)
    const offset = (d.getRoadSurfaceWidthAtDistance(station) / 2 + 2) * side
    return [p.x + n.x * offset, p.z + n.z * offset]
  })]))
  process.stdout.write(JSON.stringify({ triangles, endpoints }))
} else process.stdout.write(JSON.stringify(triangles))
}
