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
const at50mDistances = distances.map(distance => distance === 100 ? 60 : distance)
const at50mVertex = 20 * stride + 20
at50mDistances[at50mVertex] = 50
const simplifiedAt50m = d.createBudgetTerrainGeometry(source, n, n, Uint32Array.from(starts), at50mDistances)
const at50mVertices = new Set(Array.from(simplifiedAt50m.index.array))
assert.ok(simplifiedAt50m.index.count < source.index.count / 2, '50mより外の平滑地形が簡略化されていません')
assert.ok(at50mVertices.has(at50mVertex), '道路から50mの境界地形が簡略化されています')
simplifiedAt50m.dispose()
const canopySurface = d.createBudgetTerrainGeometry(source, n, n, Uint32Array.from(starts), distances, 'canopy')
assert.ok(canopySurface.index.count < source.index.count, '林冠用の地表を簡略化')
const canopyVertices = new Set(Array.from(canopySurface.index.array))
assert.ok(canopyVertices.has(30 * stride + 30), '林冠でも急な起伏を保持')
for (let z = 0; z <= 5; z++) for (let x = 0; x <= n; x++)
  assert.ok(canopyVertices.has(z * stride + x), '林冠用地表の道路近傍を保持')
canopySurface.dispose()
assert.ok(reduced.index.count < source.index.count / 2)
const collisionSurface = d.createBudgetTerrainGeometry(source, n, n, Uint32Array.from(starts), distances, 'collision')
assert.ok(collisionSurface.index.count <= reduced.index.count, '衝突面で表示色・法線による過剰な分割が残っています')
assert.deepEqual(Object.keys(collisionSurface.attributes), ['position'], '衝突面に不要な属性があります')
const collisionVertices = new Set(Array.from(collisionSurface.index.array))
assert.ok(collisionVertices.has(30 * stride + 30), '衝突面で急な起伏が消えています')
for (let z = 0; z <= 5; z++) for (let x = 0; x <= n; x++)
  assert.ok(collisionVertices.has(z * stride + x), '衝突面の道路近傍が簡略化されています')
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
    assert.ok(Math.abs(u * a[1] + v * b[1] + w * c[1] - expected) <= 0.201)
    found = true; break
  }
  assert.ok(found, '地表に穴がない')
}
const collisionTriangles = []
for (let i = 0; i < collisionSurface.index.count; i += 3) {
  collisionTriangles.push([collisionSurface.index.getX(i), collisionSurface.index.getX(i + 1), collisionSurface.index.getX(i + 2)]
    .map(v => [p.getX(v), p.getY(v), p.getZ(v)]))
}
const sampleSourceHeight = (x, z) => {
  const ix = Math.min(n - 1, Math.floor(x)), iz = Math.min(n - 1, Math.floor(z))
  const u = x - ix, v = z - iz, a = iz * stride + ix, b = a + 1, c = a + stride, e = c + 1
  return u + v <= 1
    ? p.getY(a) * (1 - u - v) + p.getY(b) * u + p.getY(c) * v
    : p.getY(e) * (u + v - 1) + p.getY(b) * (1 - v) + p.getY(c) * (1 - u)
}
let collisionMaxError = 0
for (let z2 = 0; z2 <= n * 2; z2++) for (let x2 = 0; x2 <= n * 2; x2++) {
  const x = x2 / 2, z = z2 / 2, px = 10 + x * 5, pz = 10 + z * 5
  const expected = sampleSourceHeight(x, z)
  let found = false
  for (const [a, b, c] of collisionTriangles) {
    if (px < Math.min(a[0], b[0], c[0]) || px > Math.max(a[0], b[0], c[0])
      || pz < Math.min(a[2], b[2], c[2]) || pz > Math.max(a[2], b[2], c[2])) continue
    const den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
    const u = ((b[2] - c[2]) * (px - c[0]) + (c[0] - b[0]) * (pz - c[2])) / den
    const v = ((c[2] - a[2]) * (px - c[0]) + (a[0] - c[0]) * (pz - c[2])) / den, w = 1 - u - v
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue
    collisionMaxError = Math.max(collisionMaxError, Math.abs(u * a[1] + v * b[1] + w * c[1] - expected))
    found = true; break
  }
  assert.ok(found, '衝突面に穴があります')
}
assert.ok(collisionMaxError <= 2.001, `衝突面の高さ誤差が上限を超えます: ${collisionMaxError}`)
console.log(`省メモリ地形検証成功: 起伏・道路・全境界 / 衝突面${collisionSurface.index.count / 3}三角形・格子間を含む最大差${collisionMaxError.toFixed(3)}m`)
collisionSurface.dispose()
