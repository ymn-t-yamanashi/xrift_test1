import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: "export * from './roadGeometry'; export * from './constants'",
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const before = d.createRoadRenderPoints(undefined, false)
const after = d.ROAD_RENDER_POINTS
assert.equal(before.length, after.length)
let maximumShift = 0, outsideSummitShift = 0
for (let i = 0; i < after.length; i++) {
  const a = before[i], b = after[i]
  assert.equal(b.distanceMeters, a.distanceMeters)
  assert.equal(b.y, a.y, '道路の縦断が変化しています')
  maximumShift = Math.max(maximumShift, Math.hypot(b.x - a.x, b.z - a.z))
  if (Math.abs(a.distanceMeters - 6641.735) >= 50) {
    outsideSummitShift = Math.max(outsideSummitShift, Math.hypot(b.x - a.x, b.z - a.z))
  }
}
for (const i of [0, after.length - 1]) {
  assert.equal(after[i].x, before[i].x)
  assert.equal(after[i].z, before[i].z)
}
const heading = (a, b) => Math.atan2(b.x - a.x, b.z - a.z)
const angle = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const turns = (points) => {
  let peak = 0, peakStation = 0, sum = 0
  for (let s = 1; s < points.at(-1).distanceMeters - 1; s += 0.5) {
    const a = d.getRoadRenderPointAtDistance(s - 1, points)
    const b = d.getRoadRenderPointAtDistance(s, points)
    const c = d.getRoadRenderPointAtDistance(s + 1, points)
    const turn = angle(heading(a, b), heading(b, c))
    sum += turn * turn
    if (turn > peak) { peak = turn; peakStation = s }
  }
  return { peak, peakStation, sum }
}
const oldTurns = turns(before), newTurns = turns(after)
assert.ok(maximumShift < 4 && outsideSummitShift < 2, `水平移動が大きすぎます ${maximumShift}m`)
assert.ok(newTurns.peak < oldTurns.peak * 0.8, '急な方向変化が改善していません')
assert.ok(newTurns.sum < oldTurns.sum, '全線の方向変化が増えています')
const previousAlignment = d.smoothRoadHorizontalAlignment(before)
const summitPeak = points => {
  let peak = 0
  for (let s = 6625; s <= 6660; s += 0.5) {
    const a = d.getRoadRenderPointAtDistance(s - 1, points)
    const b = d.getRoadRenderPointAtDistance(s, points)
    const c = d.getRoadRenderPointAtDistance(s + 1, points)
    peak = Math.max(peak, angle(heading(a, b), heading(b, c)))
  }
  return peak
}
assert.ok(summitPeak(after) < summitPeak(previousAlignment) * 0.4, '山頂交差部の折返しが急すぎます')
console.log(`水平線形検証成功: 1m方向変化の最大 ${(oldTurns.peak * 180 / Math.PI).toFixed(2)}→${(newTurns.peak * 180 / Math.PI).toFixed(2)}度 / 最大移動 ${maximumShift.toFixed(3)}m / 縦断・端点維持`)
