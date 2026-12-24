import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
const bundle = await build({ stdin: {
  contents: "export * from './terrainBudget'; export { BufferGeometry, Float32BufferAttribute } from 'three'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const n = 64, stride = n + 1, positions = [], colors = [], indices = [], starts = [], distances = []
for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
  const y = x === 30 && z === 30 ? 30 : 0
  positions.push(10 + x * 5, y, 10 + z * 5); colors.push(0.5, 0.5, 0.5)
  distances.push(z < 5 ? 0 : 100)
}
for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
  starts.push(indices.length)
  const a = z * stride + x; indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1)
}
starts.push(indices.length)
const source = new d.BufferGeometry()
source.setAttribute('position', new d.Float32BufferAttribute(positions, 3))
source.setAttribute('color', new d.Float32BufferAttribute(colors, 3))
source.setIndex(indices); source.computeVertexNormals()
const reduced = d.createBudgetTerrainGeometry(source, n, n, Uint32Array.from(starts), distances)
const canopySurface = d.createBudgetTerrainGeometry(source, n, n, Uint32Array.from(starts), distances, true)
assert.ok(canopySurface.index.count <= reduced.index.count, '林冠用の地表を簡略化')
const canopyVertices = new Set(Array.from(canopySurface.index.array))
assert.ok(canopyVertices.has(30 * stride + 30), '林冠でも急な起伏を保持')
for (let z = 0; z <= 5; z++) for (let x = 0; x <= n; x++)
  assert.ok(canopyVertices.has(z * stride + x), '林冠用地表の道路近傍を保持')
canopySurface.dispose()
assert.ok(reduced.index.count < source.index.count / 2)
const p = source.getAttribute('position'), idx = reduced.index, edges = new Map(), vertices = new Set()
for (let i = 0; i < idx.count; i += 3) {
  const tri = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]
  tri.forEach(v => vertices.add(v))
  for (let j = 0; j < 3; j++) {
    const a = tri[j], b = tri[(j + 1) % 3], key = Math.min(a, b) + ':' + Math.max(a, b)
    edges.set(key, (edges.get(key) ?? 0) + 1)
  }
}
assert.ok(vertices.has(30 * stride + 30), '急な起伏を保持')
for (let z = 0; z <= 5; z++) for (let x = 0; x <= n; x++) assert.ok(vertices.has(z * stride + x), '道路近傍を保持')
for (const [key, count] of edges) {
  const [a, b] = key.split(':').map(Number)
  const boundary = (a % stride === 0 && b % stride === 0) || (a % stride === n && b % stride === n)
    || (Math.floor(a / stride) === 0 && Math.floor(b / stride) === 0)
    || (Math.floor(a / stride) === n && Math.floor(b / stride) === n)
  assert.equal(count, boundary ? 1 : 2, '区画の接続 ' + key)
}
const tris = []
for (let i = 0; i < idx.count; i += 3) {
  const t = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]
  tris.push(t.map(v => [p.getX(v), p.getY(v), p.getZ(v)]))
}
for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
  const px = 10 + x * 5, pz = 10 + z * 5, expected = p.getY(z * stride + x)
  let found = false
  for (const [a, b, c] of tris) {
    if (px < Math.min(a[0], b[0], c[0]) || px > Math.max(a[0], b[0], c[0])
      || pz < Math.min(a[2], b[2], c[2]) || pz > Math.max(a[2], b[2], c[2])) continue
    const den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
    const u = ((b[2] - c[2]) * (px - c[0]) + (c[0] - b[0]) * (pz - c[2])) / den
    const v = ((c[2] - a[2]) * (px - c[0]) + (a[0] - c[0]) * (pz - c[2])) / den, w = 1 - u - v
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue
    assert.ok(Math.abs(u * a[1] + v * b[1] + w * c[1] - expected) <= 0.401)
    found = true; break
  }
  assert.ok(found, '地表に穴がない')
}
console.log('省メモリ地形検証成功: 起伏・道路・全境界・高さ誤差')
