import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
const bundle = await build({ stdin: {
  contents: "export * from './routeFrame'; export { ROAD_RENDER_POINTS } from './roadGeometry'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const { getRouteFrame, ROAD_RENDER_POINTS: points } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const linear = (points, distanceMeters) => {
  const d = Math.max(points[0].distanceMeters, Math.min(points[points.length - 1].distanceMeters, distanceMeters))
  let i = points.findIndex((p, j) => j < points.length - 1 && p.distanceMeters <= d && points[j + 1].distanceMeters >= d)
  if (i < 0) i = points.length - 2
  const a = points[i], b = points[i + 1], t = (d - a.distanceMeters) / (b.distanceMeters - a.distanceMeters || 1)
  const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz) || 1
  return { point: { distanceMeters: d, x: a.x + dx * t, y: a.y + (b.y - a.y) * t, z: a.z + dz * t },
    heading: Math.atan2(dx, dz), normal: { x: -dz / length, z: dx / length } }
}
const last = points.at(-1).distanceMeters
const distances = [-100, 0, last, last + 100]
for (let i = 0; i < points.length; i += 251) distances.push(points[i].distanceMeters, points[i].distanceMeters + 0.037)
for (const d of distances) assert.deepEqual(getRouteFrame(points, d), linear(points, d))
const duplicate = [
  { distanceMeters: 0, x: 0, y: 0, z: 0 }, { distanceMeters: 1, x: 1, y: 0, z: 0 },
  { distanceMeters: 1, x: 2, y: 0, z: 0 }, { distanceMeters: 2, x: 3, y: 0, z: 0 },
]
for (const d of [0, 1, 1.5, 2]) assert.deepEqual(getRouteFrame(duplicate, d), linear(duplicate, d))
console.log('道路フレーム検証成功:', distances.length, '地点・端点・重複距離')
