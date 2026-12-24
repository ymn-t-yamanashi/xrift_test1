import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { analyzeFrameTrace, analyzeFrameTraceFile } from './analyze-frame-trace.mjs'

const traceEvents = [
  { name: 'FireAnimationFrame', ph: 'X', pid: 1, tid: 2, ts: 1000, dur: 13000, tdur: 4000 },
  { name: 'xrift-render-start-0', ph: 'I', pid: 1, tid: 2, ts: 3000 },
  { name: 'xrift-render-end-0', ph: 'I', pid: 1, tid: 2, ts: 13000 },
  { name: 'MajorGC', ph: 'X', pid: 1, tid: 2, ts: 2000, dur: 500 },
  { name: 'MajorGC', ph: 'X', pid: 1, tid: 3, ts: 2000, dur: 3000 },
  { name: 'FireAnimationFrame', ph: 'X', pid: 1, tid: 3, ts: 13000, dur: 19000, tdur: 19000 },
  { name: 'FireAnimationFrame', ph: 'X', pid: 1, tid: 2, ts: 14500, dur: 3000, tdur: 3000 },
  { name: 'xrift-frame-start-0', ph: 'I', pid: 1, tid: 2, ts: 1200 },
  { name: 'xrift-slow-0-14.0ms', ph: 'I', pid: 1, tid: 2, ts: 15000 },
  { name: 'xrift-slow-1-9.0ms', ph: 'I', pid: 2, tid: 4, ts: 17000 },
]
assert.deepEqual(analyzeFrameTrace({ traceEvents }), [
  { mark: 'xrift-slow-0-14.0ms', previousFrame: { wallMs: 13, cpuMs: 4, offCpuMs: 9,
    gc: [{ name: 'MajorGC', milliseconds: 0.5 }], renderMs: 10 } },
  { mark: 'xrift-slow-1-9.0ms', previousFrame: null },
])
assert.throws(() => analyzeFrameTrace({}))
const adjacent = analyzeFrameTrace({ traceEvents: [
  { name: 'FireAnimationFrame', ph: 'X', pid: 1, tid: 2, ts: 1000, dur: 1200, tdur: 1100 },
  { name: 'FireAnimationFrame', ph: 'X', pid: 1, tid: 2, ts: 2250, dur: 12500, tdur: 3200 },
  { name: 'xrift-frame-start-0', ph: 'I', pid: 1, tid: 2, ts: 2180 },
  { name: 'xrift-slow-0-12.7ms', ph: 'I', pid: 1, tid: 2, ts: 15000 },
] })
assert.deepEqual(adjacent[0].previousFrame, { wallMs: 12.5, cpuMs: 3.2, offCpuMs: 9.3, gc: [] })
const directory = await mkdtemp(join(tmpdir(), 'xrift-trace-'))
try {
  const tracePath = join(directory, 'trace.json')
  const largePrefix = 'x'.repeat(128 * 1024)
  const ignored = { name: 'ignored', ph: 'I', pid: 9, tid: 9, ts: 0, args: { text: 'braces } ] and escaped quote \\"' } }
  await writeFile(tracePath, JSON.stringify({ metadata: largePrefix, traceEvents: [ignored, ...traceEvents] }))
  assert.deepEqual(await analyzeFrameTraceFile(tracePath), analyzeFrameTrace({ traceEvents }))
} finally {
  await rm(directory, { recursive: true, force: true })
}
console.log('フレームトレース検証成功: スレッド・CPU時間・GCの対応')
