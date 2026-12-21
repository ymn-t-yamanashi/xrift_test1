import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadGeometry'; export * from './terrainGeometry'; export * from './terrainPlacement';
    export * from './terrainHeight'; export * from './routeSpatialIndex'; export * from './constants'; export * from './roadCrossfall';
    export { getShizuokaRoadsideGroundHeight } from './shizuokaTerrain';
    export { BufferGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const terrain = d.createTerrainGeometry(points), p = terrain.terrain.getAttribute('position'), faces = terrain.terrain.getIndex()
const material = new d.MeshBasicMaterial({ side: d.DoubleSide })
let checked = 0, underRoad = 0
for (const [station, direction] of [[0, -1], [points.at(-1).distanceMeters, 1]]) {
  const frame = d.getRoadRenderPointAtDistance(station), forward = [Math.sin(frame.heading), Math.cos(frame.heading)]
  const normal = [-Math.cos(frame.heading), Math.sin(frame.heading)], localFaces = []
  for (let i = 0; i < faces.count; i += 3) {
    const a = faces.getX(i), b = faces.getX(i + 1), c = faces.getX(i + 2)
    const radius = direction < 0 ? 55 : 20
    if ([a, b, c].every(k => Math.abs(p.getX(k) - frame.x) > radius)
      || [a, b, c].every(k => Math.abs(p.getZ(k) - frame.z) > radius)) continue
    localFaces.push(a, b, c)
  }
  const local = new d.BufferGeometry()
  local.setAttribute('position', p); local.setIndex(localFaces)
  const mesh = new d.Mesh(local, material); mesh.updateMatrixWorld()
  const height = (along, lateral) => {
    const x = frame.x + forward[0] * along + normal[0] * lateral
    const z = frame.z + forward[1] * along + normal[1] * lateral
    const ray = new d.Raycaster(new d.Vector3(x, frame.y + 30, z), new d.Vector3(0, -1, 0))
    return { x, z, hit: ray.intersectObject(mesh)[0] }
  }
  // 道路の外側に地形の穴が残らないことを描画三角形で確認する。
  for (let along = 0.25; along <= 8; along += 0.25) for (let lateral = -8; lateral <= 8; lateral += 0.5) {
    const { x, z, hit } = height(along * direction, lateral)
    assert.ok(hit, `道路端の地形に穴があります ${station}m / ${along} / ${lateral}`)
    const sampled = d.getClippedTerrainSurfaceHeight(x, z, points, index)
      ?? d.getTerrainShoulderSurfaceHeight(x, z, points, index)
    assert.ok(sampled !== null && Math.abs(hit.point.y - sampled) < 0.001, '描画地形と接地計算が一致しません')
    checked++
  }
  // 道路端付近の地形が舗装へ突き出さないことを確認する。
  for (let distance = 0.1; distance <= 15; distance += 0.1) for (let j = -10; j <= 10; j++) {
    const s = station - direction * distance
    const f = d.getRoadRenderPointAtDistance(s), n = d.getRoadCorridorNormalAtDistance(points, s)
    const lateral = d.getRoadSurfaceWidthAtDistance(s) / 2 * j / 10
    const x = f.x + n.x * lateral, z = f.z + n.z * lateral
    const ray = new d.Raycaster(new d.Vector3(x, f.y + 30, z), new d.Vector3(0, -1, 0))
    const hit = ray.intersectObject(mesh)[0]
    if (!hit) continue
    const road = f.y + d.ROAD_SURFACE_Y_OFFSET_METERS + d.getRoadCrossfallHeight(lateral, s)
    assert.ok(hit.point.y < road - 0.003, `地形が舗装へ侵入 ${s}m / ${lateral}m / ${(hit.point.y - road).toFixed(4)}m`)
    underRoad++
  }
  if (direction < 0) {
    const origin = d.getShizuokaRoadsideGroundHeight(frame.x, frame.z)
    assert.notEqual(origin, null)
    let squared = 0, count = 0
    for (let along = 8; along <= 25; along++) for (let lateral = -12; lateral <= 12; lateral++) {
      const { x, z, hit } = height(-along, lateral)
      const lp = d.getShizuokaRoadsideGroundHeight(x, z)
      assert.ok(hit && lp !== null, '始点後方の公開地表が欠損しています')
      const error = hit.point.y - (frame.y + lp - origin)
      squared += error * error; count++
    }
    const rmse = Math.sqrt(squared / count)
    assert.ok(rmse < 0.25, `始点後方の地表差 ${rmse.toFixed(3)}m`)
    console.log(`始点後方の公開地表照合 RMSE ${rmse.toFixed(3)}m / ${count}点`)
  }
  local.dispose()
}
assert.ok(underRoad > 0)
terrain.terrain.dispose(); terrain.drainage.dispose(); material.dispose()
console.log(`道路端の地形検証成功: ${checked}点 / 舗装下の重なり${underRoad}点`)
