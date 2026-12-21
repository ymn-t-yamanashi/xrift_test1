import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  entryPoints: [new URL('../nihondaira-world/src/warningSignAppearance.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { drawCurveWarningSign } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

const draw = (kind, direction = 1) => {
  const calls = []
  const context = {}
  for (const method of ['clearRect', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke',
    'save', 'restore', 'translate', 'scale', 'bezierCurveTo']) {
    context[method] = (...args) => calls.push([method, ...args])
  }
  drawCurveWarningSign(context, kind, direction)
  return { calls, context }
}
for (const kind of ['curve', 'reverse-curve']) {
  const right = draw(kind), left = draw(kind, -1)
  assert.deepEqual(right.calls[0], ['clearRect', 0, 0, 256, 256])
  assert.ok(right.calls.some(c => c[0] === 'bezierCurveTo'))
  assert.equal(right.context.fillStyle, '#22221e')
  assert.equal(right.context.strokeStyle, '#22221e')
  assert.ok(!right.calls.some(c => c[0] === 'scale'))
  assert.deepEqual(left.calls.filter(c => c[0] === 'translate' || c[0] === 'scale'),
    [['translate', 256, 0], ['scale', -1, 1]])
  const border = right.calls.filter(c => c[0] === 'moveTo').slice(0, 2)
  assert.deepEqual(border, [['moveTo', 128, 4], ['moveTo', 128, 13]])
}
assert.notDeepEqual(draw('curve').calls, draw('reverse-curve').calls)
const world = await readFile(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
assert.ok(world.includes("makeCurveWarningTexture('curve')") && world.includes("makeCurveWarningTexture('reverse-curve')"))
console.log('カーブ警戒標識検証成功: 202・204の曲線、縁、左右反転')
