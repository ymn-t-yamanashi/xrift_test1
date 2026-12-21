import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from '../nihondaira-world/node_modules/three/build/three.module.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export * from './roadsidePavedVerge'
    export * from './roadVergeData'
    export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
    export { getRoadCrossfallHeight } from './roadCrossfall'
    export { ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
    export { createRouteSegmentIndex } from './routeSpatialIndex'
    export { getRoadSurfaceWidthAtDistance } from './constants'
    export { getRoadsideParkingHeight } from './roadsideParking'
    export { isNearMappedRoadArea } from './mappedRoadArea'
  ` },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const geometry = d.createRoadVergeGeometry(points, index)
const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
const mesh = new Mesh(geometry, new MeshBasicMaterial())
mesh.updateMatrixWorld()
const ray = new Raycaster(), origin = new Vector3(), down = new Vector3(0, -1, 0)
const { from, to, side } = d.ROAD_VERGE
assert.equal(side, -1)
assert.equal(d.getRoadVergeWidth(from), 0)
assert.equal(d.getRoadVergeWidth(to), 0)
assert.ok(d.getRoadVergeWidth(6435) > 6)
let hits = 0
for (let i = 0; i < p.count; i++) {
  const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
  assert.ok([x, y, z].every(Number.isFinite))
  assert.ok(n.getY(i) > 0, '舗装面が裏返っています')
  assert.ok(d.isNearMappedRoadArea(x, z, 0.25), '公開道路区域の外へ出ています')
  assert.ok(d.isNearRoadVerge(x, z, 0.03), `植生除外範囲の外へ出ています ${i} / ${from + Math.floor(i / 13) / 4}m`)
  const ground = d.getRoadsideParkingHeight(x, z, points, index)
  assert.ok(y - ground >= -0.06 && y - ground <= 0.041, '地表との段差')
  if (i % 13 === 0) {
    const station = from + Math.floor(i / 13) / 4, road = d.getRoadRenderPointAtDistance(station, points)
    const offset = (d.getRoadSurfaceWidthAtDistance(station) / 2 - 0.12) * side
    const roadHeight = road.y + d.ROAD_SURFACE_Y_OFFSET_METERS + d.getRoadCrossfallHeight(offset, station)
    assert.ok(Math.abs(y - roadHeight - 0.002) < 0.0001, '本線との接合高')
  }
}
for (let s = from + 0.25; s < to; s += 0.25) {
  const q = d.getRoadVergePoint(s, d.getRoadSurfaceWidthAtDistance(s) / 2 + d.getRoadVergeWidth(s) / 2, points)
  origin.set(q.x, 500, q.z); ray.set(origin, down)
  assert.ok(ray.intersectObject(mesh).length > 0, '舗装帯に穴があります')
  hits++
}
geometry.dispose(); mesh.material.dispose()
console.log(`路端舗装帯検証成功: ${from}〜${to}m / ${p.count}頂点 / 衝突照合${hits}点`)
