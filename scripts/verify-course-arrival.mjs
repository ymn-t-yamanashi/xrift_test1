import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  entryPoints: [new URL('../nihondaira-world/src/courseArrival.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { INITIAL_COURSE_ARRIVAL, getCourseArrivalState, dismissCourseArrival } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
)
const end = { x: 100, y: 20, z: -50 }
const at = (x, y = 1.65, z = 0) => ({ x: end.x + x, y: end.y + y, z: end.z + z })
let state = INITIAL_COURSE_ARRIVAL
assert.equal(getCourseArrivalState(state, at(9), end), state)
assert.equal(getCourseArrivalState(state, at(0, 10), end), state, '上空では表示しません')
assert.equal(getCourseArrivalState(state, at(0, -10), end), state, '地下では表示しません')
assert.equal(getCourseArrivalState(state, at(NaN), end), state)
state = getCourseArrivalState(state, at(7), end)
assert.deepEqual(state, { inZone: true, visible: true })
state = dismissCourseArrival(state)
assert.deepEqual(state, { inZone: true, visible: false })
assert.equal(getCourseArrivalState(state, at(10), end), state, '境界で案内が再表示されません')
state = getCourseArrivalState(state, at(13), end)
assert.deepEqual(state, { inZone: false, visible: false })
state = getCourseArrivalState(state, at(0, 1.65, 7), end)
assert.deepEqual(state, { inZone: true, visible: true }, '再訪時に案内を表示します')
state = getCourseArrivalState(state, at(20), end)
assert.deepEqual(state, { inZone: false, visible: true }, '閉じるまで案内を保持します')
assert.deepEqual(dismissCourseArrival(state), INITIAL_COURSE_ARRIVAL)
console.log('終点案内検証成功: 接近・高度・境界・閉じる・再訪')
