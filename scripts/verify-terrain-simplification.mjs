import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: { contents: `export * from './terrainSimplification'; export { BufferGeometry, Float32BufferAttribute } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname }, bundle: true, format: 'esm', platform: 'node', write: false })
const { createDistantTerrainGeometry, BufferGeometry, Float32BufferAttribute } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const n = 8, positions = [], colors = [], indices = [], starts = [], distances = []
const v = (x, z) => z * (n + 1) + x
for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
  positions.push(40 + x * 5, x * 0.1 + z * 0.2, 40 + z * 5)
  colors.push(0.5, 0.6, 0.7); distances.push(100)
}
for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
  starts.push(indices.length)
  const a = v(x, z), b = v(x + 1, z), c = v(x, z + 1), d = v(x + 1, z + 1)
  indices.push(a, c, b, b, c, d)
}
starts.push(indices.length)
const source = new BufferGeometry()
source.setAttribute('position', new Float32BufferAttribute(positions, 3))
source.setAttribute('color', new Float32BufferAttribute(colors, 3))
source.setIndex(indices)
const simplify = () => createDistantTerrainGeometry(source, n, n, Uint32Array.from(starts), distances)
const edges = (index) => {
  const counts = new Map()
  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    for (let j = 0; j < 3; j++) {
      const key = [tri[j], tri[(j + 1) % 3]].sort((a, b) => a - b).join(':')
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return counts
}
const boundary = index => [...edges(index)].filter(([, count]) => count === 1).map(([key]) => key).sort()
const distant = simplify()
assert.ok(distant.getIndex().count < source.getIndex().count * 0.65)
assert.deepEqual(boundary(distant.getIndex()), boundary(source.getIndex()))
assert.ok([...edges(distant.getIndex()).values()].every(count => count <= 2))
// 道路近傍、急な高低差、色境界は元の格子を保持する。
distances[v(3, 3)] = 20
source.getAttribute('position').setY(v(5, 5), 9)
source.getAttribute('color').setX(v(5, 3), 1)
const protectedMesh = simplify()
const used = new Set(protectedMesh.getIndex().array)
for (const id of [v(3, 3), v(5, 5), v(5, 3)]) assert.ok(used.has(id))
assert.deepEqual(boundary(protectedMesh.getIndex()), boundary(source.getIndex()))
for (const geometry of [distant, protectedMesh, source]) geometry.dispose()
console.log('遠方地形の削減・境界接続・道路と地形変化の保持を検証成功')
