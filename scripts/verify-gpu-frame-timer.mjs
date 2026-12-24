import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ entryPoints: [new URL('../nihondaira-world/bench/gpuFrameTimer.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false })
const { createGpuFrameTimer, isHardwareRenderer } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

let disjoint = false, available = false, deleted = 0, begins = 0, ends = 0, stateQueries = 0
const gl = {
  QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2,
  getExtension: () => ({ TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 }),
  createQuery: () => ({}), beginQuery: () => begins++, endQuery: () => ends++,
  getParameter: () => { stateQueries++; return disjoint },
  getQueryParameter: (_, key) => key === 1 ? available : 2_500_000,
  deleteQuery: () => deleted++,
}
const timer = createGpuFrameTimer(gl)
assert.equal(timer.supported, true)
assert.deepEqual(timer.poll(), [])
assert.equal(stateQueries, 0)
timer.begin(); timer.end()
assert.deepEqual(timer.status(), { pending: 1, skipped: 0, disjoint: 0 })
assert.deepEqual(timer.poll(), [])
available = true
assert.deepEqual(timer.poll(), [2.5])
assert.deepEqual(timer.status(), { pending: 0, skipped: 0, disjoint: 0 })
const completedQueries = stateQueries
assert.deepEqual(timer.poll(), [])
assert.equal(stateQueries, completedQueries)
timer.begin(); timer.end(); disjoint = true
assert.deepEqual(timer.poll(), [])
assert.equal(deleted, 2)
assert.deepEqual(timer.status(), { pending: 0, skipped: 0, disjoint: 1 })
timer.begin(); timer.dispose()
assert.equal(begins, ends)
assert.equal(deleted, 3)
const capped = createGpuFrameTimer(gl)
for (let index = 0; index < 9; index += 1) { capped.begin(index); capped.end() }
assert.deepEqual(capped.status(), { pending: 8, skipped: 1, disjoint: 0 })
capped.dispose()
assert.equal(createGpuFrameTimer({ getExtension: () => null }).supported, false)
for (const renderer of ['', 'unknown renderer', 'ANGLE SwiftShader', 'llvmpipe', 'Software Rasterizer', 'Apple M4 Software']) assert.equal(isHardwareRenderer(renderer), false)
assert.equal(isHardwareRenderer('ANGLE (Apple, Apple M4, Metal)'), true)
console.log('GPU時間計測検証成功 非同期・無効値・解放・描画方式判別')
