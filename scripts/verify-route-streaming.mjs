import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  entryPoints: [new URL('../nihondaira-world/src/routeStreaming.ts', import.meta.url).pathname],
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const { findNearestRoutePointIndex, getRoutePointWindow, routeWindowContainsDistance, routeWindowContainsRange, routeWindowOverlapsRange } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const points = [0, 100, 200, 300, 400].map(distanceMeters => ({ distanceMeters, x: distanceMeters, y: 0, z: 0 }))
const middle = getRoutePointWindow(points, 200, 100)
assert.deepEqual([middle.startDistanceMeters, middle.endDistanceMeters], [100, 300])
assert.deepEqual(middle.points.map(point => point.distanceMeters), [0, 100, 200, 300])
const start = getRoutePointWindow(points, 0, 100)
assert.deepEqual([start.startDistanceMeters, start.endDistanceMeters], [0, 100])
assert.equal(routeWindowContainsDistance(start.points, 0), true)
assert.equal(routeWindowContainsDistance(start.points, 200), false)
assert.equal(routeWindowContainsRange(middle.points, 100, 300), true)
assert.equal(routeWindowContainsRange(middle.points, 100, 300, 1), false)
assert.equal(routeWindowContainsRange(middle.points, 250, 150), false)
assert.equal(routeWindowOverlapsRange(middle.points, 290, 350), true)
assert.equal(routeWindowOverlapsRange(middle.points, 350, 390), false)
assert.equal(findNearestRoutePointIndex(middle.points, 250), 2)
assert.equal(findNearestRoutePointIndex(middle.points, 299), 3)
assert.equal(findNearestRoutePointIndex(middle.points, 301), null)
assert.throws(() => getRoutePointWindow(points, 200, 0), RangeError)
console.log('経路ストリーミング検証成功: 中間・起点・重なり・範囲外・不正入力')
