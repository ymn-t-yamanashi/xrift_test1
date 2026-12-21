import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../nihondaira-world/node_modules/three/build/three.module.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export { ROAD_RENDER_POINTS } from './roadGeometry'
    export { createRoadGeometry } from './roadMesh'
    export { createRoadsidePulloutGeometry } from './roadsidePullout'
    export { createRoadVergeGeometry } from './roadsidePavedVerge'
    export { ROADSIDE_PULLOUT } from './roadsidePulloutData'
    export { ROAD_VERGE } from './roadVergeData'
    export { createRouteSegmentIndex } from './routeSpatialIndex'
  ` }, bundle: true, platform: 'node', format: 'esm', write: false,
})
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const material = new MeshBasicMaterial(), ray = new Raycaster(), origin = new Vector3(), down = new Vector3(0, -1, 0)
let maximumGap = 0, checks = 0
for (const [range, create] of [[d.ROADSIDE_PULLOUT, d.createRoadsidePulloutGeometry], [d.ROAD_VERGE, d.createRoadVergeGeometry]]) {
  const samples = points.flatMap((p, i) => p.distanceMeters >= range.from - 1 && p.distanceMeters <= range.to + 1 && i % 5 === 0 ? [i] : [])
  const road = d.createRoadGeometry(points, samples), pavement = create(points, index)
  const roadMesh = new Mesh(road, material), pavementMesh = new Mesh(pavement, material)
  roadMesh.updateMatrixWorld(); pavementMesh.updateMatrixWorld()
  const p = pavement.getAttribute('position')
  for (let i = 0; i < p.count; i += 13 * 12) {
    origin.set(p.getX(i), 500, p.getZ(i)); ray.set(origin, down)
    const roadHit = ray.intersectObject(roadMesh)[0], pavementHit = ray.intersectObject(pavementMesh)[0]
    assert.ok(roadHit && pavementHit, '本線と拡幅面の重なり')
    const gap = pavementHit.point.y - roadHit.point.y
    assert.ok(gap >= 0.0005 && gap <= 0.004, `接合部の高さ差 ${gap}m`)
    maximumGap = Math.max(maximumGap, gap); checks++
  }
  road.dispose(); pavement.dispose()
}
material.dispose()
console.log(`本線と路端舗装の接合検証成功: ${checks}点 / 最大差 ${(maximumGap * 1000).toFixed(2)}mm`)
