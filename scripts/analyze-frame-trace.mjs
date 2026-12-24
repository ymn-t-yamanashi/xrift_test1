import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Chrome の slow マーク直前に完了した同一スレッドの RAF と CPU 時間を対応させる。
export const analyzeFrameTrace = (trace) => {
  if (!Array.isArray(trace?.traceEvents)) throw new Error('Chrome の JSON トレースが必要です')
  const threads = new Map(), marks = [], anchors = new Map()
  for (const event of trace.traceEvents) {
    if (!Number.isFinite(event.ts)) continue
    if (event.name?.startsWith('xrift-slow-')) marks.push(event)
    const anchor = /^xrift-frame-start-(\d+)$/.exec(event.name ?? '')
    if (anchor) anchors.set(event.pid + ':' + event.tid + ':' + anchor[1], event.ts)
    if (event.ph !== 'X' || !Number.isFinite(event.dur)) continue
    if (event.name !== 'FireAnimationFrame' && event.name !== 'MajorGC' && event.name !== 'MinorGC') continue
    const key = event.pid + ':' + event.tid
    if (!threads.has(key)) threads.set(key, { frames: [], gc: [] })
    threads.get(key)[event.name === 'FireAnimationFrame' ? 'frames' : 'gc'].push(event)
  }
  for (const thread of threads.values()) thread.frames.sort((a, b) => a.ts - b.ts)
  return marks.sort((a, b) => a.ts - b.ts).map(mark => {
    const thread = threads.get(mark.pid + ':' + mark.tid)
    const id = /^xrift-slow-(\d+)-/.exec(mark.name)?.[1]
    const anchor = id === undefined ? undefined : anchors.get(mark.pid + ':' + mark.tid + ':' + id)
    // performance.now とトレースの時刻差で、開始マークが直前の枠へ入る場合がある。
    const frame = anchor === undefined ? undefined : thread?.frames.findLast(
      e => e.ts <= anchor + 500 && anchor < e.ts + e.dur)
    if (!frame) return { mark: mark.name, previousFrame: null }
    const wallMs = frame.dur / 1000
    const cpuMs = Number.isFinite(frame.tdur) ? frame.tdur / 1000 : null
    const gc = thread.gc.filter(e => e.ts < frame.ts + frame.dur && e.ts + e.dur > frame.ts)
      .map(e => ({ name: e.name, milliseconds: e.dur / 1000 }))
    return { mark: mark.name, previousFrame: { wallMs, cpuMs,
      offCpuMs: cpuMs === null ? null : Math.max(0, wallMs - cpuMs), gc } }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.argv[2]) throw new Error('使い方: node scripts/analyze-frame-trace.mjs <Chrome JSONトレース>')
  const trace = JSON.parse(await readFile(process.argv[2], 'utf8'))
  console.log(JSON.stringify(analyzeFrameTrace(trace), null, 2))
}
