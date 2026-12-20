import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export { COURSE_BUS_STOPS } from './busStopData'
    export { ROAD_CENTERLINE_POINTS, COURSE_START_DISTANCE_METERS, COURSE_END_DISTANCE_METERS } from './route'
    export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
  ` },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const route = data.ROAD_CENTERLINE_POINTS
const index = data.createRouteSegmentIndex(route)
assert.deepEqual(data.COURSE_BUS_STOPS.map(stop => stop.name), ['遊木の森入口', '日本平夢テラス入口', '日本平ロープウェイ'])
for (const stop of data.COURSE_BUS_STOPS) {
  const projection = data.getNearestRouteProjection(stop.x, stop.z, route, index)
  assert.ok(Math.abs(projection.nearestDistance - stop.lateralDistanceMeters) < 0.02)
  assert.ok(Math.abs(projection.nearestDistanceMeters - stop.distanceMeters) < 0.02)
  assert.ok(projection.nearestDistance < 30)
  assert.ok(projection.nearestDistanceMeters >= data.COURSE_START_DISTANCE_METERS && projection.nearestDistanceMeters <= data.COURSE_END_DISTANCE_METERS)
}
console.log('公開バス停位置の照合成功')
