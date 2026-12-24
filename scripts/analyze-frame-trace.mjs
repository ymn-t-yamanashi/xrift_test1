import { createReadStream } from 'node:fs'
import { resolve } from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { pathToFileURL } from 'node:url'

// Chrome の slow マーク直前に完了した同一スレッドの RAF と CPU 時間を対応させる。
export const analyzeFrameTrace = (trace) => {
  if (!Array.isArray(trace?.traceEvents)) throw new Error('Chrome の JSON トレースが必要です')
  const threads = new Map(), marks = [], anchors = new Map(), renderMarks = new Map()
  for (const event of trace.traceEvents) {
    if (!Number.isFinite(event.ts)) continue
    if (event.name?.startsWith('xrift-slow-')) marks.push(event)
    const anchor = /^xrift-frame-start-(\d+)$/.exec(event.name ?? '')
    if (anchor) anchors.set(event.pid + ':' + event.tid + ':' + anchor[1], event.ts)
    const renderMark = /^xrift-render-(start|end)-(\d+)$/.exec(event.name ?? '')
    if (renderMark) {
      const key = event.pid + ':' + event.tid + ':' + renderMark[2]
      const times = renderMarks.get(key) ?? {}
      times[renderMark[1]] = event.ts
      renderMarks.set(key, times)
    }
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
    const render = renderMarks.get(mark.pid + ':' + mark.tid + ':' + id)
    return { mark: mark.name, previousFrame: { wallMs, cpuMs,
      offCpuMs: cpuMs === null ? null : Math.max(0, wallMs - cpuMs), gc,
      ...(Number.isFinite(render?.start) && Number.isFinite(render?.end) && render.end >= render.start
        ? { renderMs: (render.end - render.start) / 1000 } : {}) } }
  })
}

// 788MBを超えるChromeトレースでも全JSON文字列を一度に保持しない。
export const analyzeFrameTraceFile = async (path) => {
  const stream = createReadStream(path)
  const decoder = new StringDecoder('utf8')
  const events = []
  let pending = '', found = false, done = false
  let eventText = '', depth = 0, inString = false, escaped = false
  const isRelevant = (event) => event?.name?.startsWith('xrift-slow-')
    || /^xrift-frame-start-\d+$/.test(event?.name ?? '')
    || /^xrift-render-(?:start|end)-\d+$/.test(event?.name ?? '')
    || event?.name === 'FireAnimationFrame' || event?.name === 'MajorGC' || event?.name === 'MinorGC'
  const consume = (input) => {
    let text = input
    if (!found) {
      pending += text
      const match = /"traceEvents"\s*:\s*\[/.exec(pending)
      if (!match) {
        pending = pending.slice(-256)
        return
      }
      found = true
      text = pending.slice(match.index + match[0].length)
      pending = ''
    }
    for (const character of text) {
      if (done) return
      if (depth === 0) {
        if (character === ']') { done = true; return }
        if (character === ',' || /\s/.test(character)) continue
        if (character !== '{' && character !== '[') throw new Error('ChromeトレースのtraceEvents配列を解析できません')
        eventText = character
        depth = 1
        inString = false
        escaped = false
        continue
      }
      eventText += character
      if (inString) {
        if (escaped) escaped = false
        else if (character === '\\') escaped = true
        else if (character === '"') inString = false
        continue
      }
      if (character === '"') inString = true
      else if (character === '{' || character === '[') depth += 1
      else if (character === '}' || character === ']') {
        depth -= 1
        if (depth === 0) {
          const event = JSON.parse(eventText)
          if (isRelevant(event)) events.push(event)
          eventText = ''
        }
      }
    }
  }
  for await (const chunk of stream) {
    consume(decoder.write(chunk))
    if (done) break
  }
  if (!done) consume(decoder.end())
  if (!found || !done || depth !== 0) throw new Error('Chromeトレースに完全なtraceEvents配列がありません')
  return analyzeFrameTrace({ traceEvents: events })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.argv[2]) throw new Error('使い方: node scripts/analyze-frame-trace.mjs <Chrome JSONトレース>')
  console.log(JSON.stringify(await analyzeFrameTraceFile(process.argv[2]), null, 2))
}
