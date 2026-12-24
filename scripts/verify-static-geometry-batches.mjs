import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
const bundle = await build({ stdin: {
  contents: "export * from './staticGeometryBatches'; export * from './sceneBeforeRender'; export { BoxGeometry, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute, Float16BufferAttribute, Scene } from 'three'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const material = new d.MeshBasicMaterial()
const entries = [0, 20, 600, -20].map((x, i) => ({ key: String(i), name: 'terrain',
  geometry: new d.BoxGeometry(4, 2, 4).translate(x, 0, 20), material }))
assert.throws(() => d.createStaticGeometryBatches(entries, 0))
const batches = d.createStaticGeometryBatches(entries)
assert.equal(batches.length, 3)
for (const batch of batches) for (const entry of batch.entries)
  assert.ok(batch.bounds.containsBox(entry.geometry.boundingBox))
assert.equal(batches.reduce((n, b) => n + b.entries.length, 0), entries.length)
const sizeProbeEntries = [[239, 0], [240, 0], [-1, 0], [-240, 0], [0, 240]].map(([x, z], i) => {
  const geometry = new d.BoxGeometry(4, 2, 4).translate(x, 0, z)
  return { key: `size-${i}`, name: 'terrain', geometry, material }
})
for (const [size, expected] of [[240, 4], [384, 2], [480, 2]]) {
  const grouped = d.createStaticGeometryBatches(sizeProbeEntries, size)
  assert.equal(grouped.length, expected, `${size}m区画の境界・負座標を保持`)
  assert.equal(grouped.reduce((n, batch) => n + batch.entries.length, 0), sizeProbeEntries.length,
    `${size}m区画で各形状を一度だけ割り当てる`)
  for (const batch of grouped) for (const entry of batch.entries)
    assert.ok(batch.bounds.containsBox(entry.geometry.boundingBox), `${size}m区画の境界箱を包含`)
}
sizeProbeEntries.forEach(entry => entry.geometry.dispose())
const position = new d.Float32BufferAttribute([0,0,0, 1,0,0, 0,0,1, 1,0,1], 3)
const color = new d.Float32BufferAttribute([1,0,0, 0,1,0, 0,0,1, 1,1,1], 3)
const make = (indices, colors = color) => {
  const g = new d.BufferGeometry()
  g.setAttribute('position', position); g.setAttribute('color', colors); g.setIndex(indices)
  return g
}
const first = make([0, 2, 1]), second = make([1, 2, 3])
const different = make([0, 1, 2], new d.Float32BufferAttribute(new Array(12).fill(0.5), 3))
const merged = d.mergeStaticGeometryEntries([first, second, different].map((geometry, i) =>
  ({ key: String(i), name: 'terrain', geometry, material })))
assert.equal(merged.length, 1)
const combined = merged[0].geometry
assert.equal(combined.index.count, 9)
assert.equal(combined.getAttribute('position').count, 7, '共有頂点を再利用し、異なる属性は保持')
for (const [i, original] of [first, second, different].entries()) for (let j = 0; j < 3; j++) {
  const from = original.index.getX(j), to = combined.index.getX(i * 3 + j)
  for (const name of ['position', 'color']) for (let c = 0; c < 3; c++)
    assert.equal(combined.getAttribute(name).getComponent(to, c), original.getAttribute(name).getComponent(from, c))
}
const cells = d.mergeStaticGeometryEntries([
  { key: 'terrain-a', name: 'terrain', geometry: first, material },
  { key: 'terrain-b', name: 'terrain', geometry: second, material },
  { key: 'horizon-a', name: 'horizon', geometry: first, material },
  { key: 'horizon-b', name: 'horizon', geometry: second, material },
], entry => entry.name === 'terrain')
assert.equal(cells.length, 3, '地形セルは別々にし、遠景は結合')
assert.equal(cells[0].geometry, first); assert.equal(cells[1].geometry, second)
assert.notEqual(cells[2].geometry, first); assert.notEqual(cells[2].geometry, second)
cells[2].geometry.dispose()
first.addGroup(0, 3, 0)
assert.equal(d.mergeStaticGeometryEntries([{ key: 'grouped', name: 'terrain', geometry: first, material }])[0].geometry, first)
const half = make([0, 1, 2])
half.setAttribute('color', new d.Float16BufferAttribute(new Uint16Array(12), 3))
const morph = make([0, 1, 2])
morph.morphAttributes.position = [position]
for (const geometry of [half, morph]) {
  const entries = [geometry, geometry].map((g, i) => ({ key: String(i), name: 'terrain', geometry: g, material }))
  assert.equal(d.mergeStaticGeometryEntries(entries).length, 2, '特殊属性を保持')
}
const scene = new d.Scene(), calls = [], original = scene.onBeforeRender
const removeA = d.addSceneBeforeRender(scene, () => calls.push('a'))
const removeB = d.addSceneBeforeRender(scene, () => calls.push('b'))
assert.equal(d.isSceneBeforeRenderActive(scene), true)
removeA()
scene.onBeforeRender()
assert.deepEqual(calls, ['b'])
removeB(); assert.equal(scene.onBeforeRender, original)
const removeC = d.addSceneBeforeRender(scene, () => calls.push('c'))
const wrapped = scene.onBeforeRender
scene.onBeforeRender = (...args) => wrapped.apply(scene, args)
assert.equal(d.isSceneBeforeRenderActive(scene), false, '外部ラッパー時は安全な表示へ戻す')
removeC()
scene.onBeforeRender()
assert.deepEqual(calls, ['b'], '外部ラッパーがあっても解除')
scene.onBeforeRender = original
const removeD = d.addSceneBeforeRender(scene, () => calls.push('d'))
scene.onBeforeRender(); removeD()
assert.deepEqual(calls, ['b', 'd'], '外部ラッパー解除後に再登録')
assert.equal(scene.onBeforeRender, original)
for (const g of [first, second, different, combined]) g.dispose()
half.dispose(); morph.dispose()
entries.forEach(e => e.geometry.dispose()); material.dispose()
console.log('静的描画区画検証成功: 境界・負座標・全メッシュ')
