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
assert.ok(worldSource.includes('<SummitParking points={ROAD_RENDER_POINTS} />'), '山頂駐車場がワールドに配置されていません')
assert.ok(worldSource.includes('<CuboidCollider args={[layout.widthMeters / 2, 0.02, layout.depthMeters / 2]} />'), '駐車場へ入るための歩行可能な衝突面がありません')
assert.ok(worldSource.includes("context.fillText('日本平ホテル'"), 'ホテル名の文字案内板がありません')
assert.ok(worldSource.includes('const createSummitParkingMarkings'), '駐車区画線がありません')
assert.ok(fixtureSource.includes('SUMMIT_PARKING_PROTOTYPE'), '近似駐車寸法が記録されていません')

console.log(`山頂駐車場を検証しました。${parking.widthMeters}m×${parking.depthMeters}m、${parking.stallCountPerSide * 2}区画、道路終点から歩行可能。道路内・舗装内の樹木除外も確認しました。寸法は推定です。`)
