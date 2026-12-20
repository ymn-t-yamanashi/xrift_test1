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
let previous
for (let i = 0; i < points.length; i++) {
  const p = points[i]
  if (p.distanceMeters < d.SUMMIT_ROAD_FROM || p.distanceMeters > d.SUMMIT_ROAD_TO) continue
  if (!d.hasOrangeCenterLineAt(p.distanceMeters)) throw Error('山頂区間の中央線種別が変わっています')
  const n = d.getRouteMiterNormal(points, i), half = d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
  const line = d.ORANGE_CENTER_LINE_WIDTH_METERS / 2
  const row = [half, line, 0, -line, -half].map(offset => [p.x + n.x * offset, p.z + n.z * offset])
  if (previous) for (let j = 0; j < 4; j++) {
    const material = j === 1 || j === 2 ? 1 : 0
    triangles.push([material, previous[j], row[j], previous[j + 1]],
      [material, previous[j + 1], row[j], row[j + 1]])
  }
  previous = row
}
process.stdout.write(JSON.stringify(triangles))
