import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  entryPoints: [new URL('../nihondaira-world/src/roadSignAppearance.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { getPavementNumberUvs, drawPavementNumber, drawSpeedLimitSign } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

// 頂点順は始点の正方向側、終点の正方向側、始点の負方向側、終点の負方向側。
// 逆方向の車線では文字の上下と左右を同時に反転する。
assert.deepEqual(getPavementNumberUvs(-1), [1, 0, 1, 1, 0, 0, 0, 1])
assert.deepEqual(getPavementNumberUvs(1), [0, 1, 0, 0, 1, 1, 1, 0])
for (const side of [-1, 1]) {
  const uv = getPavementNumberUvs(side)
  assert.equal(uv.length, 8)
  assert.ok(uv.every(v => v === 0 || v === 1))
  assert.equal(new Set(Array.from({ length: 4 }, (_, i) => uv.slice(i * 2, i * 2 + 2).join(','))).size, 4)
}

const calls = []
const ctx = {
  measureText: () => ({ actualBoundingBoxLeft: 2, actualBoundingBoxRight: 390, actualBoundingBoxAscent: 280, actualBoundingBoxDescent: 4 }),
}
for (const name of ['save', 'translate', 'scale', 'fillText', 'restore', 'clearRect', 'beginPath', 'arc', 'fill', 'stroke'])
  ctx[name] = (...args) => calls.push([name, ...args])
drawPavementNumber(ctx, '40', '#eeeae2', 512)
assert.deepEqual(calls.find(c => c[0] === 'translate'), ['translate', 256, 256])
assert.deepEqual(calls.find(c => c[0] === 'scale'), ['scale', 512 * 0.9 / 392, 512 * 0.9 / 284])
assert.deepEqual(calls.find(c => c[0] === 'fillText'), ['fillText', '40', -194, 138])
calls.length = 0
drawSpeedLimitSign(ctx, 40)
assert.equal(ctx.fillStyle, '#17549a')
assert.equal(ctx.strokeStyle, '#c82f2b')
assert.deepEqual(calls.find(c => c[0] === 'fillText'), ['fillText', '40', 128, 132])
assert.deepEqual(calls.find(c => c[0] === 'arc').slice(1, 4), [128, 128, 112])
const world = await readFile(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
assert.ok(world.includes('getPavementNumberUvs(marking.side)') && world.includes('drawPavementNumber(context, text, color, canvas.width)'))
assert.ok(world.includes('drawSpeedLimitSign(context, speedKph)'))
console.log('最高速度標識・路面数字検証成功: 色・文字領域・両車線のUV')
