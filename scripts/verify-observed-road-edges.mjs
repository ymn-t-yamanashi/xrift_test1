import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadGeometry'; export * from './roadMesh'; export * from './roadMeshSampling';
    export * from './roadEdgeGeometry'; export * from './observedRoadEdgeOffsets'; export * from './constants';
    export * from './roadCrossfall'; export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const material = new d.MeshBasicMaterial({ side: d.DoubleSide })
let count = 0, maxError = 0
for (const section of d.OBSERVED_ROAD_EDGE_OFFSETS) {
  const start = section.points[0][0], end = section.points.at(-1)[0]
  assert.equal(d.getObservedRoadEdgeOffset(start, section.side), 0)
  assert.equal(d.getObservedRoadEdgeOffset(end, section.side), 0)
  const points = d.ROAD_RENDER_POINTS.filter(p => p.distanceMeters >= start - 5 && p.distanceMeters <= end + 5)
  const samples = d.getRoadMeshSampleIndices(points)
  const edge = d.createRoadEdgeGeometry(points, samples), road = d.createRoadGeometry(points, samples)
  const mesh = new d.Mesh(road, [material, material])
  mesh.updateMatrixWorld()
  const pos = edge.getAttribute('position')
  for (let i = 0; i < samples.length; i++) {
    const p = points[samples[i]], s = p.distanceMeters
    if (s <= start || s >= end) continue
    const n = d.getRoadCorridorNormal(points, samples[i])
    const offset = d.getRoadWidthAtDistance(s) / 2 - 0.18 + d.getObservedRoadEdgeOffset(s, section.side)
    assert.ok(offset + 0.04 < d.getRoadSurfaceWidthAtDistance(s) / 2, '白線が舗装面から外れています')
    const index = (section.side === -1 ? 0 : samples.length * 2) + i * 2
    const x = (pos.getX(index) + pos.getX(index + 1)) / 2
    const z = (pos.getZ(index) + pos.getZ(index + 1)) / 2
    const y = (pos.getY(index) + pos.getY(index + 1)) / 2
    assert.ok(Math.hypot(x - p.x - n.x * offset * section.side, z - p.z - n.z * offset * section.side) < 0.002)
    const hit = new d.Raycaster(new d.Vector3(x, y + 2, z), new d.Vector3(0, -1, 0)).intersectObject(mesh)[0]
    assert.ok(hit, '白線の下に道路面がありません')
    const error = Math.abs(y - hit.point.y - 0.004)
    maxError = Math.max(maxError, error)
    assert.ok(error < 0.004, `${s}m の白線高さ差 ${error}m`)
    count++
  }
  edge.dispose(); road.dispose()
}
material.dispose()
console.log(`路端白線検証成功: ${count}断面 / 路面との差の誤差最大 ${(maxError * 1000).toFixed(3)}mm`)
