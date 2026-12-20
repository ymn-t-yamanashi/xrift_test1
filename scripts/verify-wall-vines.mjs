import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { contents: "export * from './wallVines'", resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { createWallVineGeometry } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const geometry = createWallVineGeometry()
const position = geometry.getAttribute('position')
for (const name of ['position', 'color', 'normal']) {
  const attribute = geometry.getAttribute(name)
  assert.equal(attribute.count, position.count)
  assert.ok([...attribute.array].every(Number.isFinite))
}
assert.ok(position.count / 3 <= 150)
geometry.computeBoundingBox()
const bounds = geometry.boundingBox
assert.ok(bounds.min.y >= -0.62 && bounds.max.y <= 0.06)
assert.ok(bounds.min.x >= -0.30 && bounds.max.x <= 0.30)
assert.ok(bounds.min.z >= -0.02 && bounds.max.z <= 0.05)
geometry.dispose()
console.log(`壁面の葉を検証しました。共有形状${position.count / 3}三角形`)
