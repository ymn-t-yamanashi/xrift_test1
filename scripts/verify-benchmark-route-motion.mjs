import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const result = await build({
  stdin: {
    contents: `export { getBenchmarkRouteMotion } from './routeMotion'`,
    resolveDir: new URL('../nihondaira-world/bench/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { getBenchmarkRouteMotion } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`)
const end = 6985.531, speed = 20
assert.deepEqual(getBenchmarkRouteMotion(0, 0, speed, end), { distanceMeters: 0, direction: 1 })
assert.deepEqual(getBenchmarkRouteMotion(0, end / speed, speed, end), { distanceMeters: end, direction: 1 })
assert.deepEqual(getBenchmarkRouteMotion(0, (end + 1) / speed, speed, end), { distanceMeters: end - 1, direction: -1 })
assert.deepEqual(getBenchmarkRouteMotion(0, end * 2 / speed, speed, end), { distanceMeters: 0, direction: 1 })
assert.deepEqual(getBenchmarkRouteMotion(end - 1, 0.1, speed, end), { distanceMeters: end - 1, direction: -1 })
assert.throws(() => getBenchmarkRouteMotion(end + 1, 0, speed, end), RangeError)
console.log('ベンチ移動駅程検証成功: 始点・山頂折返し・周回境界')
