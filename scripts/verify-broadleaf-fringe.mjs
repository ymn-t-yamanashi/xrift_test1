import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './forestGeometry'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const anchor = { position: [1, 2, 0], scale: [0.5, 0.4, 0.5], seed: 3 }
const fringe = d.createBroadleafFringe([anchor])
const p = fringe.getAttribute('position'), uv = fringe.getAttribute('uv'), normal = fringe.getAttribute('normal')
assert.equal(p.count, 24)
for (let i = 0; i < p.count; i++) {
  assert.ok([p.getX(i), p.getY(i), p.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i)].every(Number.isFinite))
  assert.ok(uv.getX(i) > 0 && uv.getX(i) < 1 && uv.getY(i) > 0 && uv.getY(i) < 1)
}
for (const start of [0, 12]) {
  const distance = i => Math.hypot((p.getX(i) - 1) / 0.5, (p.getY(i) - 2) / 0.4, p.getZ(i) / 0.5)
  assert.ok(distance(start) < 1, '枝葉の付け根が葉群から離れています')
  assert.ok(Math.max(...Array.from({ length: 12 }, (_, i) => distance(start + i))) > 1, '輪郭に出ていません')
}
const near = d.createBroadleafCanopyGeometry(), woodland = d.createBroadleafCanopyGeometry(true)
const far = d.createDistantBroadleafCanopyGeometry()
const triangles = g => (g.index?.count ?? g.getAttribute('position').count) / 3
assert.ok(triangles(near) <= 700 && triangles(woodland) < 500 && triangles(far) <= 200)
for (const g of [fringe, near, woodland, far]) g.dispose()
console.log(`広葉樹の輪郭検証成功: 近距離${triangles(near)}・林内${triangles(woodland)}・遠方${triangles(far)}三角形`)
