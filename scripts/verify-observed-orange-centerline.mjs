import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadGeometry'; export * from './roadMesh'; export * from './roadMeshSampling';
    export * from './observedOrangeCenterline'; export * from './roadCrossfall';
    export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS.filter(p => p.distanceMeters >= 4198 && p.distanceMeters <= 4382)
const samples = d.getRoadMeshSampleIndices(points)
for (const [s, offset] of d.OBSERVED_ORANGE_CENTERLINE_OFFSETS) {
  assert.ok(Math.abs(d.getObservedOrangeCenterlineOffset(s) - offset) < 1e-9)
  assert.ok(samples.some(i => Math.abs(points[i].distanceMeters - s) < 1e-7), '補正節点がありません')
}
const geometry = d.createRoadGeometry(points, samples)
const material = new d.MeshBasicMaterial({ side: d.DoubleSide })
const mesh = new d.Mesh(geometry, [material, material])
mesh.updateMatrixWorld()
let checked = 0, maxHeightError = 0
for (let s = 4201; s < 4380; s += 1) {
  const p = d.getRoadRenderPointAtDistance(s, points)
  const n = d.getRoadCorridorNormalAtDistance(points, s)
  const center = d.getObservedOrangeCenterlineOffset(s)
  const probes = [[center, true], [center - 0.11, false], [center + 0.11, false]]
  if (Math.abs(center) < 0.04 || Math.abs(center) > 0.1) probes.push([0, Math.abs(center) < 0.04])
  for (const [u, paint] of probes) {
    const ray = new d.Raycaster(new d.Vector3(p.x + n.x * u, p.y + 3, p.z + n.z * u), new d.Vector3(0, -1, 0))
    const hit = ray.intersectObject(mesh)[0]
    assert.ok(hit, `${s}m に路面がありません`)
    assert.equal(hit.face.materialIndex === 1, paint, `${s}m / 横位置 ${u}m の塗装範囲が不正です`)
    const error = Math.abs(hit.point.y - p.y - d.ROAD_SURFACE_Y_OFFSET_METERS - d.getRoadCrossfallHeight(u, s))
    maxHeightError = Math.max(maxHeightError, error)
    assert.ok(error < 0.004, `${s}m の横断勾配誤差 ${error}m`)
    checked++
  }
}
geometry.dispose(); material.dispose()
console.log(`橙色中央線検証成功: ${checked}点 / 高さ差最大 ${maxHeightError.toFixed(4)}m`)
