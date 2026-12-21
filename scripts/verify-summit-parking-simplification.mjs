import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from '../nihondaira-world/node_modules/three/build/three.module.js'

const bundle = await build({ stdin: {
  contents: `export * from './summitParkingSurface'; export * from './summitFacilities';
    export * from './summitParkingData'; export { ROAD_RENDER_POINTS } from './roadGeometry';
    export { getRoadsideParkingHeight } from './roadsideParking';
    export { getNearestRouteProjection, createRouteSegmentIndex } from './routeSpatialIndex';
    export { getRoadCrossfallHeight } from './roadCrossfall'; export * from './constants';
    export { createParkingSurfaceSampler } from './roadsideParkingMarkings'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const parking = d.createSummitParkingSurface(points), layout = parking.layout
// 従来の最大辺長1.5mの舗装を独立に生成し、同じ地形条件で比較する。
const referenceHeight = (x, z) => {
  const ground = d.getRoadsideParkingHeight(x, z, points, index) + 0.10
  const p = d.getNearestRouteProjection(x, z, points, index)
  const half = d.getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2
  const t = Math.max(0, Math.min(1, (p.nearestDistance - half) / 2))
  const blend = 1 - t * t * (3 - 2 * t)
  const road = p.nearestHeight + d.ROAD_SURFACE_Y_OFFSET_METERS
    + d.getRoadCrossfallHeight(Math.max(-half, Math.min(half, p.signedLateralDistance)), p.nearestDistanceMeters) - 0.035
  return ground + (road - ground) * blend - layout.centerY
}
const positions = [], indices = [], vertices = new Map()
const vertex = ([x, z]) => {
  const key = x.toFixed(5) + ':' + z.toFixed(5)
  if (vertices.has(key)) return vertices.get(key)
  const i = positions.length / 3, p = d.getSummitParkingLocalCoordinates(x, z, layout)
  positions.push(p.x, referenceHeight(x, z), p.z); vertices.set(key, i)
  return i
}
const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const triangle = (a, b, c) => {
  const lengths = [length(a, b), length(b, c), length(c, a)]
  const longest = lengths.indexOf(Math.max(...lengths))
  if (lengths[longest] > 1.5) {
    if (longest === 0) { const m = mid(a, b); triangle(a, m, c); triangle(m, b, c) }
    else if (longest === 1) { const m = mid(b, c); triangle(a, b, m); triangle(a, m, c) }
    else { const m = mid(c, a); triangle(a, b, m); triangle(m, b, c) }
    return
  }
  indices.push(vertex(a), vertex(b), vertex(c))
}
const outline = d.SUMMIT_PARKING_OUTLINE
for (const [a, b, c] of ShapeUtils.triangulateShape(outline.map(([x, z]) => new Vector2(x, z)), []))
  triangle(outline[a], outline[b], outline[c])
const reference = new BufferGeometry()
reference.setAttribute('position', new Float32BufferAttribute(positions, 3)); reference.setIndex(indices)
const sample = d.createParkingSurfaceSampler(reference), errors = []
for (let z = 766.75; z < 881.2; z += 0.5) for (let x = 2326.25; x < 2425.4; x += 0.5) {
  if (!d.isInsideSummitParkingFootprint(x, z, layout)) continue
  const p = d.getSummitParkingLocalCoordinates(x, z, layout)
  errors.push(Math.abs(parking.heightAt(p.x, p.z) - sample(p.x, p.z)))
}
errors.sort((a, b) => a - b)
assert.ok(errors.length > 20000)
assert.ok(errors.at(-1) < 0.025, '舗装高の最大差が2.5cmを超えています')
const oldTriangles = indices.length / 3, newTriangles = parking.surface.getIndex().count / 3
assert.ok(newTriangles < oldTriangles * 0.5, '描画面の削減が不足しています')
// 舗装上面の内部辺が共有され、分割境界に亀裂がないことを確認する。
const pos = parking.surface.getAttribute('position'), ix = parking.surface.getIndex(), edges = new Map()
const key = i => [pos.getX(i).toFixed(4), pos.getZ(i).toFixed(4)].join(':')
for (let i = 0; i < ix.count; i += 3) {
  const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2)
  const area = (pos.getX(b) - pos.getX(a)) * (pos.getZ(c) - pos.getZ(a))
    - (pos.getZ(b) - pos.getZ(a)) * (pos.getX(c) - pos.getX(a))
  if (Math.abs(area) < 1e-7) continue
  assert.ok(area < 0, '舗装上面の向き')
  for (const [p, q] of [[a, b], [b, c], [c, a]]) {
    const k = [key(p), key(q)].sort().join('/')
    const edge = edges.get(k)
    if (edge) edge.count++
    else edges.set(k, { p, q, count: 1 })
  }
}
for (const { p, q, count } of edges.values()) {
  assert.ok(count <= 2, '舗装上面の辺が重複しています')
  if (count === 2) continue
  const lx = (pos.getX(p) + pos.getX(q)) / 2, lz = (pos.getZ(p) + pos.getZ(q)) / 2
  const cos = Math.cos(layout.heading), sin = Math.sin(layout.heading)
  const x = layout.centerX + lx * cos + lz * sin, z = layout.centerZ - lx * sin + lz * cos
  const distance = Math.min(...outline.map(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length], dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    return Math.hypot(x - ax - t * dx, z - az - t * dz)
  }))
  assert.ok(distance < 0.001, '舗装内部に未共有の辺があります')
}
console.log(`山頂舗装の簡略化検証成功: ${oldTriangles}→${newTriangles}面 / ${errors.length}点 / 最大差 ${errors.at(-1).toFixed(4)}m / 95%点 ${errors[Math.floor(errors.length * 0.95)].toFixed(4)}m`)
reference.dispose(); parking.surface.dispose(); parking.markings.dispose()
