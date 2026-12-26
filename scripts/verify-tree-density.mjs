import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './treeDensity'; export { Matrix4, Quaternion, Vector3 } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const trees = Array.from({ length: 99 }, (_, index) => ({ id: index, x: index * 3.7, z: Math.sin(index) * 12, scale: 1 }))
const selected = d.retainAndEnlargeTreePopulation(trees, tree => ({ x: tree.x, z: tree.z }),
  (tree, multiplier) => ({ ...tree, scale: tree.scale * multiplier }), 7)
const repeated = d.retainAndEnlargeTreePopulation(trees, tree => ({ x: tree.x, z: tree.z }),
  (tree, multiplier) => ({ ...tree, scale: tree.scale * multiplier }), 7)
assert.equal(selected.length, 66)
assert.deepEqual(selected.map(tree => tree.id), repeated.map(tree => tree.id), '同じ場所から同じ木を選ぶ')
assert.ok(selected.every(tree => Math.abs(tree.scale - Math.sqrt(1.5)) < 1e-12))

const matrices = Array.from({ length: 9 }, (_, index) => ({
  matrix: new d.Matrix4().makeScale(2, 3, 4).setPosition(index, 0, index * 2),
}))
const spatial = d.retainAndEnlargeSpatialTrees(matrices, 9)
assert.equal(spatial.length, 6)
const scale = new d.Vector3()
spatial[0].matrix.decompose(new d.Vector3(), new d.Quaternion(), scale)
assert.ok(Math.abs(scale.x - 2 * Math.sqrt(1.5)) < 1e-10)
assert.ok(Math.abs(scale.y - 3 * Math.sqrt(1.5)) < 1e-10)
assert.ok(Math.abs(scale.z - 4 * Math.sqrt(1.5)) < 1e-10)
console.log('樹木密度検証成功: 本数2/3・決定的選別・同一ポリゴン形状の拡大')
