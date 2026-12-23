import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  entryPoints: [new URL('../nihondaira-world/src/roadSignAppearance.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { getPavementNumberUv, drawPavementNumber, drawSpeedLimitSign } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

// 頂点順は始点の正方向側、終点の正方向側、始点の負方向側、終点の負方向側。
// 逆方向の車線では文字の上下と左右を同時に反転する。
for (const side of [-1, 1]) {
  const corners = [[1, 0], [1, 1], [0, 0], [0, 1]].map(([u, v]) => getPavementNumberUv(side, u, v))
  assert.deepEqual(corners.flat(), side === -1 ? [1, 0, 1, 1, 0, 0, 0, 1] : [0, 1, 0, 0, 1, 1, 1, 0])
  assert.deepEqual(getPavementNumberUv(side, 0.2, 0.7), side === -1 ? [0.2, 0.7] : [0.8, 1 - 0.7])
}

const calls = []
const ctx = {
  measureText: () => ({ actualBoundingBoxLeft: 2, actualBoundingBoxRight: 390, actualBoundingBoxAscent: 280, actualBoundingBoxDescent: 4 }),
}
for (const name of ['save', 'translate', 'scale', 'fillText', 'restore', 'clearRect', 'beginPath', 'arc', 'fill', 'stroke', 'moveTo', 'lineTo', 'bezierCurveTo', 'closePath'])
  ctx[name] = (...args) => calls.push([name, ...args])
drawPavementNumber(ctx, '40', '#eeeae2', 512)
assert.deepEqual(calls.filter(c => c[0] === 'translate'), [['translate', 25.6, 25.6], ['translate', 294.4, 25.6]])
assert.equal(calls.filter(c => c[0] === 'fill' && c[1] === 'evenodd').length, 2)
assert.ok(calls.some(c => c[0] === 'bezierCurveTo'))
assert.ok(!calls.some(c => c[0] === 'fillText'), '数字がフォントに依存しています')
calls.length = 0
drawPavementNumber(ctx, '50', '#d9782f', 512)
assert.equal(calls.filter(c => c[0] === 'fill' && c[1] === 'evenodd').length, 2)
calls.length = 0
drawSpeedLimitSign(ctx, 40)
assert.equal(ctx.fillStyle, '#17549a')
assert.equal(ctx.strokeStyle, '#c82f2b')
assert.equal(calls.filter(c => c[0] === 'fill' && c[1] === 'evenodd').length, 2)
assert.deepEqual(calls.find(c => c[0] === 'arc').slice(1, 4), [128, 128, 112])
calls.length = 0
drawSpeedLimitSign(ctx, 30)
assert.deepEqual(calls.find(c => c[0] === 'fillText'), ['fillText', '30', 128, 132])
const world = await readFile(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
assert.ok(world.includes('createPavementNumberGeometry(road, marking)') && world.includes('drawPavementNumber(context, text, color, canvas.width)'))
assert.ok(world.includes('drawSpeedLimitSign(context, speedKph)'))
console.log('最高速度標識・路面数字検証成功: 色・文字領域・両車線のUV')
