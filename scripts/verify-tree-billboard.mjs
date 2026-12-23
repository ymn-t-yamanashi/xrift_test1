import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
const bundle = await build({ stdin: {
  contents: `export * from './treeBillboard'; export * from './canopyFade';
    export * from './forestGeometry'; export * from './forestInfill'; export * from './coniferDetail';
    export { Vector3, Color, BoxGeometry, Matrix4 } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
assert.throws(() => d.bakeTreeBillboard([]))
const camera = new d.Vector3(10, 2, 0)
const sources = [d.createDistantConiferCanopyGeometry(), d.createDistantPineCanopyGeometry(),
  d.createDistantBroadleafCanopyGeometry(), d.createDistantWoodlandGeometry('broadleaf', 1)]
for (const source of sources) {
  const first = d.bakeTreeBillboard([{ geometry: source }]), second = d.bakeTreeBillboard([{ geometry: source }])
  assert.equal(first.geometry.index.count, 6)
  const pixels = first.texture.image.data
  assert.deepEqual(pixels, second.texture.image.data)
  let opaque = 0, transparent = 0
  for (let i = 3; i < pixels.length; i += 4) pixels[i] > 128 ? opaque++ : transparent++
  assert.ok(opaque > 1000 && transparent > 1000)
  assert.ok(first.geometry.boundingSphere.radius > 0)
  const material = d.createTreeBillboardMaterial(first.texture, camera, true)
  const fade = d.createCanopyFadeMaterials(material, material, material, camera, 90)
  for (const shadow of [fade.far.depth, fade.far.distance]) {
    assert.equal(shadow.map, first.texture)
    assert.equal(shadow.alphaTest, material.alphaTest)
  }
  for (const surface of [material, fade.far.surface, fade.far.depth, fade.far.distance]) {
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <uv_vertex>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <color_fragment>\n#include <alphatest_fragment>' }
    surface.onBeforeCompile(shader, {})
    assert.equal(shader.uniforms.uTreeBillboardCamera.value, camera)
    assert.match(shader.vertexShader, /inverse\(treeWorld\)/)
    assert.match(shader.vertexShader, /treeTile/)
  }
  d.disposeCanopyFadeMaterials(fade); material.dispose()
  first.geometry.dispose(); first.texture.dispose(); second.geometry.dispose(); second.texture.dispose(); source.dispose()
}
assert.equal(d.getCanopyFadeMask(45, 110, true, undefined, 45), 3)
assert.equal(d.getCanopyFadeMask(20, 110, true, undefined, 45), 1)
assert.throws(() => d.createCanopyFadeMaterials({}, {}, {}, camera, 40, true, 100, 2.6, 24, 45))
console.log('遠景樹木検証成功: 2三角形・四方向画像・再現性・影材質・距離切替')
