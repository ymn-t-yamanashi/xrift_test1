import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './broadleafSprays'; export * from './broadleafDetail'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
assert.equal(d.BROADLEAF_SPRAY_ATLAS_SIZE, 512)
assert.equal(d.BROADLEAF_SPRAY_VARIANTS, 4)
for (let variant = 0; variant < 4; variant++) {
  const [u, v] = d.getBroadleafSprayUv(0.2, 0.8, variant)
  assert.equal(Math.floor(u * 2), variant % 2)
  assert.equal(Math.floor(v * 2), Math.floor(variant / 2))
  assert.ok(Math.abs(u * 2 % 1 - 0.2) < 1e-9 && Math.abs(v * 2 % 1 - 0.8) < 1e-9)
  assert.deepEqual(d.getBroadleafSprayUv(0.2, 0.8, variant + 4), [u, v])
}
const record = () => {
  const calls = []
  const context = new Proxy({}, {
    set(obj, key, value) { obj[key] = value; return true },
    get(obj, key) { return key in obj ? obj[key] : (...args) => calls.push([key, ...args]) },
  })
  d.drawBroadleafSprayAtlas(context)
  return calls
}
const calls = record()
assert.deepEqual(calls, record())
assert.equal(calls.filter(c => c[0] === 'clip').length, 4)
for (const [x, y] of [[0, 256], [256, 256], [0, 0], [256, 0]])
  assert.ok(calls.some(c => c[0] === 'translate' && c[1] === x && c[2] === y))
const geometry = d.createDetailedBroadleafCanopyGeometry(), uv = geometry.getAttribute('uv')
const counts = [0, 0, 0, 0]
let whites = 0
for (let i = 0; i < uv.count; i += 3) {
  const points = [0, 1, 2].map(j => [uv.getX(i + j), uv.getY(i + j)])
  if (points.every(([u, v]) => Math.abs(u - d.BROADLEAF_SPRAY_WHITE_UV) < 1e-6 && Math.abs(v - d.BROADLEAF_SPRAY_WHITE_UV) < 1e-6)) {
    whites++
    continue
  }
  const tiles = points.map(([u, v]) => Math.floor(u * 2) + 2 * Math.floor(v * 2))
  assert.ok(tiles.every(t => t === tiles[0]) && tiles[0] >= 0 && tiles[0] < 4, '葉群面が画像区画をまたいでいます')
  counts[tiles[0]]++
}
assert.ok(whites > 0 && counts.every(n => n > 100))
geometry.dispose()
console.log(`広葉樹の枝葉画像検証成功: 4種類 / 面数 ${counts.join('・')} / 立体葉・細枝 ${whites}面`)
