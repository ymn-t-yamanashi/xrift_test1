import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './summitCrosswalk'; export * from './summitCrosswalkData';
    export * from './summitRoadSurfaceData'; export * from './summitRoadSurface';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export * from './roadMeshSampling';
    export { getTerrainHeight } from './terrainHeight'; export { createRouteSegmentIndex } from './routeSpatialIndex'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const stripes = d.SUMMIT_CROSSWALK_TRIANGLES
assert.equal(stripes.length, 31)
assert.ok(stripes.every(s => s.length > 0))
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
const weights = (a, b, c, p) => {
  const det = cross(a, b, c)
  if (Math.abs(det) < 1e-12) return null
  const u = cross(b, c, p) / det, v = cross(c, a, p) / det, w = 1 - u - v
  return u >= -0.0002 && v >= -0.0002 && w >= -0.0002 ? [u, v, w] : null
}
const vertices = d.SUMMIT_SURFACE_VERTICES
const faces = d.SUMMIT_SURFACE_FACES.map(([a, b, c]) => [vertices[a], vertices[b], vertices[c]])
let area = 0, samples = 0, maxHeightError = 0
const heights = new Map()
const height = p => {
  const key = p.join(':')
  if (!heights.has(key)) heights.set(key, d.getSummitRoadGroundHeight(d.ROAD_RENDER_POINTS, ...p))
  return heights.get(key)
}
for (const stripe of stripes) for (const [a, b, c] of stripe) {
  area += Math.abs(cross(a, b, c)) / 2
  for (const p of [a, b, c, [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]]) {
    let found = false
    for (const [x, y, z] of faces) {
      const w = weights(x, y, z, p)
      if (!w) continue
      const surface = w[0] * height(x) + w[1] * height(y) + w[2] * height(z)
      maxHeightError = Math.max(maxHeightError, Math.abs(surface - height(p)))
      found = true; samples++; break
    }
    assert.ok(found, '横断歩道が舗装面の外にあります')
  }
}
assert.ok(area > 35 && area < 80, `横断歩道の面積が不正です ${area}`)
assert.ok(maxHeightError < 0.025, `舗装面との高さ差 ${maxHeightError}m`)
assert.equal(d.hasOrangeCenterLineAt(6640), false)
const geometry = d.createSummitCrosswalkGeometry(d.ROAD_RENDER_POINTS)
assert.equal(geometry.getAttribute('position').count, stripes.flat().length * 3)
geometry.dispose()
const routeIndex = d.createRouteSegmentIndex(d.ROAD_RENDER_POINTS)
let maxTerrainClearance = -Infinity, groundSamples = 0
for (let i = 0; i < faces.length; i += 12) {
  const [a, b, c] = faces[i], x = (a[0] + b[0] + c[0]) / 3, z = (a[1] + b[1] + c[1]) / 3
  const ground = d.getTerrainHeight(x, z, d.ROAD_RENDER_POINTS, routeIndex).height
  maxTerrainClearance = Math.max(maxTerrainClearance, ground - height([x, z])); groundSamples++
}
assert.ok(maxTerrainClearance < -0.24, `地形が山頂舗装に接近しています ${maxTerrainClearance}m`)
console.log(`山頂横断歩道検証成功: 31本 / ${area.toFixed(2)}m² / ${samples}点 / 舗装補間差最大 ${maxHeightError.toFixed(4)}m`)
console.log(`山頂地形検証成功: ${groundSamples}点 / 舗装下の余裕最小 ${(-maxTerrainClearance).toFixed(3)}m`)
