import assert from 'node:assert/strict'
import fs from 'node:fs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceDirectory = path.join(repositoryRoot, 'nihondaira-world', 'src')
const worldSource = fs.readFileSync(path.join(sourceDirectory, 'World.tsx'), 'utf8')
const fixtureSource = fs.readFileSync(path.join(sourceDirectory, 'roadFixtures.ts'), 'utf8')
const entry = `
  export { createTreeClearanceRouteIndex, getSummitParkingLayout, getSummitParkingLocalCoordinates, isInsideSummitParkingFootprint, shouldKeepForestTree } from './summitFacilities.ts'
  export { getRouteNormal, ROAD_RENDER_POINTS } from './roadGeometry.ts'
  export { SUMMIT_PARKING_PROTOTYPE } from './roadFixtures.ts'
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
  SUMMIT_PARKING_PROTOTYPE,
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

const parking = SUMMIT_PARKING_PROTOTYPE
const layout = getSummitParkingLayout(ROAD_RENDER_POINTS)
const routeEnd = ROAD_RENDER_POINTS.at(-1)
const routeEndLocal = getSummitParkingLocalCoordinates(routeEnd.x, routeEnd.z, layout)
const routeSegmentIndex = createTreeClearanceRouteIndex(ROAD_RENDER_POINTS)

assert.equal(parking.stallCountPerSide * 2, 24, '駐車区画数')
assert.ok(parking.aisleWidthMeters + parking.stallDepthMeters * 2 <= parking.widthMeters, '駐車列と通路が舗装幅からはみ出します')
assert.ok(parking.stallStartOffsetMeters + parking.stallCountPerSide * parking.stallWidthMeters <= parking.depthMeters, '駐車区画が舗装長からはみ出します')
closeTo(routeEndLocal.x, 0, 0.02, '道路端の中心線との横ずれ')
closeTo(routeEndLocal.z, -parking.centerOffsetFromRouteEndMeters, 0.02, '道路端と駐車区画の接続位置')
assert.ok(isInsideSummitParkingFootprint(routeEnd.x, routeEnd.z, layout), '道路終点から舗装へ歩いて入れません')
assert.ok(isInsideSummitParkingFootprint(layout.centerX, layout.centerZ, layout), '駐車区画の中心が舗装外です')
assert.equal(shouldKeepForestTree(routeEnd.x, routeEnd.z, 2.5, ROAD_RENDER_POINTS, routeSegmentIndex, layout), false, '道路終点に樹木が残ります')
assert.equal(shouldKeepForestTree(layout.centerX, layout.centerZ, 2.5, ROAD_RENDER_POINTS, routeSegmentIndex, layout), false, '駐車場内に樹木が残ります')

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
assert.ok(worldSource.includes('<SummitParking parking={parking} normalTexture={roadNormalTexture} />'), '山頂駐車場がワールドに配置されていません')
assert.ok(worldSource.includes('<mesh geometry={parking.surface} material={surfaceMaterial} receiveShadow />')
  && worldSource.includes('createRoadParkingCollision(renderGeometry, parking)')
  && worldSource.includes('<TrimeshCollider args={roadCollider} />'), '駐車場と道路の衝突面が接続されていません')
assert.ok(worldSource.includes("context.fillText('日本平ホテル'"), 'ホテル名の文字案内板がありません')
assert.ok(worldSource.includes('<mesh geometry={parking.markings}>'), '駐車区画線がありません')
assert.ok(fixtureSource.includes('SUMMIT_PARKING_PROTOTYPE'), '近似駐車寸法が記録されていません')

const surface = createSummitParkingSurface(ROAD_RENDER_POINTS)
const { Mesh, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } =
  await import('../nihondaira-world/node_modules/three/build/three.module.js')
const material = new MeshBasicMaterial({ side: DoubleSide })
const mesh = new Mesh(surface.surface, material)
mesh.updateMatrixWorld(true)
const ray = new Raycaster(), down = new Vector3(0, -1, 0)
const cos = Math.cos(layout.heading), sin = Math.sin(layout.heading)
for (let z = -18; z < parking.depthMeters / 2; z += 1.3) for (let x = -12; x < 13; x += 1.7) {
  const wx = layout.centerX + x * cos + z * sin, wz = layout.centerZ - x * sin + z * cos
  const ground = getTerrainPlacementHeight(wx, wz, ROAD_RENDER_POINTS, routeSegmentIndex,
    getTerrainHeight(wx, wz, ROAD_RENDER_POINTS, routeSegmentIndex))
  ray.set(new Vector3(x, 20, z), down)
  const hit = ray.intersectObject(mesh)[0]
  assert.ok(hit, '駐車場の舗装面に穴があります')
  closeTo(hit.point.y, surface.heightAt(x, z), 0.0001, '舗装面の補間')
  assert.ok(hit.point.y + layout.centerY - ground > 0.025
    && hit.point.y + layout.centerY - ground < 0.3, '舗装が地形に埋まるか浮いています')
}
const paint = surface.markings.getAttribute('position')
for (let i = 0; i < paint.count; i++) {
  const delta = paint.getY(i) - surface.heightAt(paint.getX(i), paint.getZ(i))
  closeTo(delta, 0.015, 0.0001, '区画線の高さ')
}
for (const x of [-3, 0, 3]) {
  const z = -parking.centerOffsetFromRouteEndMeters
  assert.ok(Math.abs(surface.heightAt(x, z)) < 0.3, '道路終点との接続高が不正です')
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
for (const z of [-parking.centerOffsetFromRouteEndMeters + 0.2, -18, -10, 0, 15]) for (const x of [-2, 0, 2]) {
  const wx = layout.centerX + x * cos + z * sin, wz = layout.centerZ - x * sin + z * cos
  const hit = physics.castRay(new RAPIER.Ray({ x: wx, y: layout.centerY + 10, z: wz }, { x: 0, y: -1, z: 0 }), 20, true)
  assert.ok(hit, '道路と駐車場の衝突面に穴があります')
  closeTo(layout.centerY + 10 - hit.timeOfImpact, layout.centerY + surface.heightAt(x, z), 0.04, '接続した衝突面の高さ')
}
assert.ok(vertices.length / 3 > roadPositionCount, '駐車場の衝突頂点がありません')
physics.free(); road.dispose()
surface.surface.dispose(); surface.markings.dispose(); material.dispose()

console.log(`山頂駐車場を検証しました。${parking.widthMeters}m×${parking.depthMeters}m、${parking.stallCountPerSide * 2}区画、道路終点から歩行可能。道路内・舗装内の樹木除外も確認しました。寸法は推定です。`)
