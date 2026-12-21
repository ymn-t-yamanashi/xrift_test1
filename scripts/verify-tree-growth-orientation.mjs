import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './treeGrowthOrientation'; export * from './treeTrunkCollision';
    export { Vector3, Matrix4, Quaternion } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const up = new d.Vector3(0, 1, 0)
for (const species of ['broadleaf', 'conifer']) {
  let min = Infinity, max = 0, displaced = 0
  for (let i = 0; i < 2000; i++) {
    const x = Math.sin(i * 3.7) * 2500, z = Math.cos(i * 1.3) * 2500, height = 4 + i % 24
    const rotation = d.getTreeGrowthRotation(x, z, i * 0.7, species, height)
    assert.deepEqual(rotation.toArray(), d.getTreeGrowthRotation(x, z, i * 0.7, species, height).toArray())
    const axis = up.clone().applyQuaternion(rotation), angle = up.angleTo(axis)
    const shift = height * Math.sin(angle)
    assert.ok(angle <= (species === 'broadleaf' ? 4.5 : 2.5) * Math.PI / 180 + 1e-9)
    assert.ok(shift <= 0.65 + 1e-9 && Math.abs(rotation.length() - 1) < 1e-9)
    const matrix = new d.Matrix4().compose(new d.Vector3(x, 12, z), rotation, new d.Vector3(2, height / 3.3, 2))
    assert.ok(new d.Vector3().applyMatrix4(matrix).distanceTo(new d.Vector3(x, 12, z)) < 1e-9)
    const trunk = d.createTreeTrunkColliders([{ matrix, kind: 'tree' }])
    assert.equal(trunk.length, 1)
    min = Math.min(min, angle); max = Math.max(max, angle)
    if (shift > 0.1) displaced++
  }
  assert.ok(max - min > 0.02 && displaced > 100, '傾きの分布が不足しています')
  console.log(`${species} 幹と樹冠の回転検証成功 / 2,000本 / 最大傾斜 ${(max * 180 / Math.PI).toFixed(2)}°`)
}
