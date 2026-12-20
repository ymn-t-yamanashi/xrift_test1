import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: "export * from './distantRidges'",
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { DISTANT_RIDGES, createDistantRidgeGeometry } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
)
assert.equal(DISTANT_RIDGES.length, 3)
for (const ridge of DISTANT_RIDGES) {
  const geometry = createDistantRidgeGeometry(ridge)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const color = geometry.getAttribute('color')
  assert.equal(position.count, normal.count)
  assert.equal(position.count, color.count)
  for (const attribute of [position, normal, color]) {
    assert.ok([...attribute.array].every(Number.isFinite))
  }
  const index = geometry.getIndex()
  assert.ok(index && index.count / 3 === 2304)
  assert.ok([...index.array].every((i) => i >= 0 && i < position.count))
  let highest = -Infinity
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    highest = Math.max(highest, y)
    assert.ok(Math.abs(x - ridge.x) <= ridge.halfWidth + 0.001)
    assert.ok(Math.abs(z - ridge.z) <= ridge.halfDepth + 0.001)
    assert.ok(normal.getY(i) > 0, '稜線の面が裏返っています')
    if (Math.abs(Math.abs(x - ridge.x) - ridge.halfWidth) < 0.01
      || Math.abs(Math.abs(z - ridge.z) - ridge.halfDepth) < 0.01) {
      assert.ok(Math.abs(y + 85) < 0.001, '稜線の端が地面へ収束していません')
    }
  }
  assert.ok(highest > -85 + (ridge.summit + 85) * 0.7 && highest <= ridge.summit)
  geometry.dispose()
}
console.log('遠景稜線検証成功: 3群 / 各2304三角形 / 端部・面向き・高さ')
