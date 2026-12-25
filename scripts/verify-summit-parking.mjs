import assert from 'node:assert/strict'
import fs from 'node:fs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceDirectory = path.join(repositoryRoot, 'nihondaira-world', 'src')
const worldSource = fs.readFileSync(path.join(sourceDirectory, 'World.tsx'), 'utf8')
const entry = `
  export { createTreeClearanceRouteIndex, getSummitParkingLayout, getSummitParkingLocalCoordinates, isInsideSummitParkingFootprint, shouldKeepForestTree } from './summitFacilities.ts'
  export { getRouteNormal, ROAD_RENDER_POINTS } from './roadGeometry.ts'
  export { SUMMIT_PARKING_OUTLINE } from './summitParkingData.ts'
  export { createSummitParkingSurface } from './summitParkingSurface.ts'
  export { createRoadParkingCollision } from './roadParkingCollision.ts'
  export { createRoadGeometry } from './roadMesh.ts'
  export { getRoadMeshSampleIndices } from './roadMeshSampling.ts'
  export { getTerrainHeight } from './terrainHeight.ts'
  export { getTerrainPlacementHeight } from './terrainPlacement.ts'
`
const bundle = await build({
  stdin: { contents: entry, resolveDir: sourceDirectory, sourcefile: 'summit-parking-verification.mjs' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const output = bundle.outputFiles[0]
const moduleUrl = `data:text/javascript;base64,${Buffer.from(output.contents).toString('base64')}`
const {
  createTreeClearanceRouteIndex,
  getRouteNormal,
  getSummitParkingLayout,
  getSummitParkingLocalCoordinates,
  isInsideSummitParkingFootprint,
  shouldKeepForestTree,
  ROAD_RENDER_POINTS,
  SUMMIT_PARKING_OUTLINE,
  createSummitParkingSurface,
  createRoadParkingCollision,
  createRoadGeometry,
  getRoadMeshSampleIndices,
  getTerrainHeight,
  getTerrainPlacementHeight,
} = await import(moduleUrl)

const closeTo = (actual, expected, tolerance, label) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: expected ${expected}, received ${actual}`)
}

const layout = getSummitParkingLayout(ROAD_RENDER_POINTS)
const routeEnd = ROAD_RENDER_POINTS.at(-1)
const routeSegmentIndex = createTreeClearanceRouteIndex(ROAD_RENDER_POINTS)
const outline = SUMMIT_PARKING_OUTLINE
const area = Math.abs(outline.reduce((sum, a, i) => {
  const b = outline[(i + 1) % outline.length]
  return sum + a[0] * b[1] - b[0] * a[1]
}, 0)) / 2
assert.ok(area > 5100 && area < 5300, '公開外形の面積')
assert.ok(isInsideSummitParkingFootprint(routeEnd.x, routeEnd.z, layout), '道路終点から舗装へ歩いて入れません')
for (const [x, z] of [[2390, 840], [2410, 840], [2370, 870], [2335, 837]]) {
  assert.ok(isInsideSummitParkingFootprint(x, z, layout), '公開外形の舗装内判定')
  assert.equal(shouldKeepForestTree(x, z, 2.5, ROAD_RENDER_POINTS, routeSegmentIndex, layout), false, '舗装内に樹木が残ります')
}
assert.equal(isInsideSummitParkingFootprint(2350, 850, layout), false, '建物側の舗装外判定')
assert.equal(isInsideSummitParkingFootprint(2350, 850, layout, 2), false, '離隔を超えた舗装外判定')

const sampleIndex = ROAD_RENDER_POINTS.findIndex((point) => point.distanceMeters >= 2500)
const sample = ROAD_RENDER_POINTS[sampleIndex]
const normal = getRouteNormal(ROAD_RENDER_POINTS, sampleIndex)
const nearRoadX = sample.x + normal.x * 5
const nearRoadZ = sample.z + normal.z * 5
const clearTreeX = sample.x + normal.x * 18
const clearTreeZ = sample.z + normal.z * 18
assert.equal(shouldKeepForestTree(nearRoadX, nearRoadZ, 2, ROAD_RENDER_POINTS, routeSegmentIndex, layout), false, '道路内へ樹木が配置されます')
assert.equal(shouldKeepForestTree(clearTreeX, clearTreeZ, 2, ROAD_RENDER_POINTS, routeSegmentIndex, layout), true, '道路から離れた樹木が誤って除外されます')

assert.ok(worldSource.includes('const SummitParking ='), '山頂駐車場コンポーネントがありません')
assert.ok(worldSource.includes('<SummitParking parking={parking} normalTexture={roadNormalTexture} whitePaint={whitePaint} />'), '山頂駐車場がワールドに配置されていません')
assert.ok(worldSource.includes('<mesh geometry={parking.surface} material={surfaceMaterial} receiveShadow />')
  && worldSource.includes('createRoadParkingCollision(renderGeometry, parking, terrainPatch)')
  && worldSource.includes("const collisionTerrain = budgetGraphics ? terrain.collisionSurface ?? terrain.distant ?? terrain.terrain : terrain.terrain")
  && worldSource.includes("await splitSummitTerrainCollisionInSlices(collisionTerrain, parking, 12,\n          { maxSliceMs: sliceMs, signal: controller.signal })")
  && worldSource.includes('<TrimeshCollider args={roadCollider} />'), '駐車場と道路の衝突面が接続されていません')
assert.ok(worldSource.includes("context.fillText('日本平ホテル'"), 'ホテル名の文字案内板がありません')
assert.ok(worldSource.includes('<mesh geometry={parking.markings} material={paintMaterial} receiveShadow />')
  && worldSource.includes('new MeshStandardMaterial({ map: whitePaint, roughness: 0.88, side: DoubleSide })'), '駐車区画線の材質がありません')
assert.ok(outline.length >= 20, '公開外形の点が不足しています')

const surface = createSummitParkingSurface(ROAD_RENDER_POINTS)
const { Mesh, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } =
  await import('../nihondaira-world/node_modules/three/build/three.module.js')
const material = new MeshBasicMaterial({ side: DoubleSide })
const mesh = new Mesh(surface.surface, material)
mesh.updateMatrixWorld(true)
const ray = new Raycaster(), down = new Vector3(0, -1, 0)
for (const [wx, wz] of [[2390, 840], [2410, 840], [2370, 870], [2335, 837], [2398.89, 785.94]]) {
  const { x, z } = getSummitParkingLocalCoordinates(wx, wz, layout)
  ray.set(new Vector3(x, 200, z), down)
  const hit = ray.intersectObject(mesh)[0]
  assert.ok(hit, '公開外形の舗装面に穴があります')
  closeTo(hit.point.y, surface.heightAt(x, z), 0.0001, '舗装面の補間')
  if (Math.hypot(wx - routeEnd.x, wz - routeEnd.z) > 15) {
    const ground = getTerrainPlacementHeight(wx, wz, ROAD_RENDER_POINTS, routeSegmentIndex,
      getTerrainHeight(wx, wz, ROAD_RENDER_POINTS, routeSegmentIndex))
    assert.ok(hit.point.y + layout.centerY - ground > 0.02
      && hit.point.y + layout.centerY - ground < 0.4, '舗装が地形に埋まるか浮いています')
  }
}
const paint = surface.markings.getAttribute('position')
const paintUv = surface.markings.getAttribute('uv')
assert.ok(paint.count > 1000, '画像で判読した区画線がありません')
assert.equal(paintUv.count, paint.count, '区画線のUV数')
for (let i = 0; i < paint.count; i += 4) {
  assert.deepEqual([0, 1, 2, 3].map(j => paintUv.getX(i + j)), [0, 1, 0, 1])
  const length = Math.hypot(paint.getX(i + 2) - paint.getX(i), paint.getZ(i + 2) - paint.getZ(i))
  closeTo((paintUv.getY(i + 2) - paintUv.getY(i)) * 12, length, 0.001, '塗装模様の距離尺度')
  closeTo(paintUv.getY(i), paintUv.getY(i + 1), 1e-6, '塗装模様の横断位置')
}
for (let i = 0; i < paint.count; i++) {
  const delta = paint.getY(i) - surface.heightAt(paint.getX(i), paint.getZ(i))
  closeTo(delta, 0.012, 0.0001, '区画線の高さ')
}
const road = createRoadGeometry(ROAD_RENDER_POINTS, getRoadMeshSampleIndices(ROAD_RENDER_POINTS))
const [vertices, indices] = createRoadParkingCollision(road, surface)
const roadPositionCount = road.getAttribute('position').count
assert.equal(indices.length, road.getIndex().count + surface.surface.getIndex().count, '衝突三角形数')
assert.ok(indices.every((index) => index < vertices.length / 3), '衝突面の頂点番号')
const RAPIER = (await import('../nihondaira-world/node_modules/@dimforge/rapier3d-compat/rapier.cjs')).default
await RAPIER.init()
const physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
const fixed = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed())
physics.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices), fixed)
physics.step()
for (const [wx, wz] of [[2398.89, 785.94], [2393.02, 806.62], [2390, 840], [2410, 840], [2370, 870]]) {
  const { x, z } = getSummitParkingLocalCoordinates(wx, wz, layout)
  const hit = physics.castRay(new RAPIER.Ray({ x: wx, y: layout.centerY + 100, z: wz }, { x: 0, y: -1, z: 0 }), 200, true)
  assert.ok(hit, '道路と駐車場の衝突面に穴があります')
  const actual = layout.centerY + 100 - hit.timeOfImpact
  assert.ok(Math.abs(actual - (layout.centerY + surface.heightAt(x, z))) < 0.08, '接続した衝突面の高さ')
}
assert.ok(vertices.length / 3 > roadPositionCount, '駐車場の衝突頂点がありません')
physics.free(); road.dispose()
surface.surface.dispose(); surface.markings.dispose(); material.dispose()

console.log(`山頂駐車場を検証しました。公開外形約${Math.round(area)}m²、道路終点から歩行可能。道路内・舗装内の樹木除外も確認しました。寸法は推定です。`)
