import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import RAPIER from '../nihondaira-world/node_modules/@dimforge/rapier3d-compat/rapier.mjs'

const bundle = await build({ stdin: {
  contents: `export * from './summitApproachMarkings'; export * from './roadGeometry';
    export * from './roadMesh'; export * from './roadMeshSampling'; export * from './constants'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS.filter(p => p.distanceMeters >= 6555 && p.distanceMeters <= 6715)
const road = d.createRoadGeometry(points, d.getRoadMeshSampleIndices(points))
const paint = d.createSummitApproachMarkings(d.ROAD_RENDER_POINTS)
assert.equal(d.SUMMIT_APPROACH_DIAMONDS.length, 2)
for (let s = 6560; s < 6600; s += 0.1) {
  const [center, width] = d.getSummitApproachHatch(s)
  assert.ok(width >= 0 && Math.abs(center) + width / 2 + 0.07 < d.getRoadWidthAtDistance(s) / 2)
  assert.equal(d.hasOrangeCenterLineAt(s), false, '白い導流帯に橙色線が重なっています')
}
await RAPIER.init()
const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
const roadPos = road.getAttribute('position')
world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(roadPos.array), new Uint32Array(road.getIndex().array)))
world.step()
const pos = paint.getAttribute('position'), idx = paint.getIndex()
let min = Infinity, max = -Infinity, samples = 0
for (let i = 0; i < idx.count; i += 9) {
  let x = 0, y = 0, z = 0
  for (let j = 0; j < 3; j++) {
    const k = idx.getX(i + j)
    x += pos.getX(k) / 3; y += pos.getY(k) / 3; z += pos.getZ(k) / 3
  }
  const hit = world.castRay(new RAPIER.Ray({ x, y: y + 2, z }, { x: 0, y: -1, z: 0 }), 4, true)
  assert.ok(hit, '導流帯が舗装外にあります')
  const gap = hit.timeOfImpact - 2
  min = Math.min(min, gap); max = Math.max(max, gap); samples++
}
assert.ok(min > 0.001 && max < 0.015, `塗装の路面余裕 ${min}〜${max}m`)
world.free(); road.dispose(); paint.dispose()
console.log(`山頂手前の導流帯・菱形検証成功: ${samples}点 / 路面余裕 ${(min * 1000).toFixed(1)}〜${(max * 1000).toFixed(1)}mm`)
