import assert from 'node:assert/strict'
import { assessNativeRender } from './render-assessment.mjs'
const budget = 1000 / 240
const good = { frames: 3600, gpuSamples: 120, frameMaxMs: budget, overBudgetFraction: 0, fpsFromMean: 240, gpuMaxMs: budget }
const run = (metrics, options = {}) => assessNativeRender([{ metrics }], { quick: false, hardware: true, ...options })
assert.equal(run(good), 'pass')
assert.equal(run(good, { quick: true }), 'hold')
assert.equal(run(good, { hardware: false }), 'hold')
assert.equal(run({ ...good, gpuSamples: 1 }), 'hold')
assert.equal(run({ ...good, gpuSamples: 90 }), 'hold')
assert.equal(run({ ...good, gpuMaxMs: null }), 'hold')
assert.equal(run({ ...good, frameMaxMs: budget + 0.01 }), 'fail')
assert.equal(run({ ...good, overBudgetFraction: 0.001 }), 'fail')
assert.equal(run({ ...good, gpuMaxMs: budget + 0.01 }), 'fail')
assert.equal(run({ ...good, fpsFromMean: 239.9 }), 'fail')
console.log('描画判定検証成功 合格・超過・計測不足')
