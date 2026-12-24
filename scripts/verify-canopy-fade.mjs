import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './canopyFade'; export * from './fadingCanopyLod'; export * from './spatialLodHierarchy';
    export { BoxGeometry, Color, Matrix4, MeshStandardMaterial, PerspectiveCamera, Vector3, Group } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const mask = d.getCanopyFadeMask
assert.deepEqual([0, 14, 15, 18, 21, 22, 77, 78, 90, 102, 103].map(x => mask(x, 90)),
  [1, 1, 3, 3, 3, 2, 2, 6, 6, 6, 4])
assert.deepEqual([0, 6, 18, 30, 31].map(x => mask(x, 18, false)), [2, 6, 6, 6, 4])
assert.equal(mask(159, 90, true, 160), 4)
assert.equal(mask(160, 90, true, 160), 0)
const cameraPosition = new d.Vector3(), base = new d.MeshStandardMaterial()
assert.throws(() => d.createCanopyFadeMaterials(base, base, base, cameraPosition, 30))
assert.throws(() => d.createCanopyFadeMaterials(base, base, base, cameraPosition, 90, true, 100))
const fade = d.createCanopyFadeMaterials(base, base, base, cameraPosition, 90, true, 160)
for (const role of ['detail', 'near', 'far']) for (const kind of ['surface', 'depth', 'distance']) {
  const material = fade[role][kind]
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <alphatest_fragment>' }
  material.onBeforeCompile(shader, {})
  assert.equal(shader.uniforms.uCanopyCamera.value, cameraPosition)
  assert.match(shader.vertexShader, /modelMatrix \* instanceMatrix/)
  assert.match(shader.fragmentShader, /canopyNoise\(\)/)
  assert.match(material.customProgramCacheKey(), new RegExp(role))
}
const geometry = new d.BoxGeometry(), camera = new d.PerspectiveCamera()
const entries = [0, 30, 100].map((x, i) => ({
  matrix: new d.Matrix4().makeTranslation(x, 0, 0), ...(i === 1 ? { color: new d.Color('red') } : {}),
}))
const lod = d.createFadingCanopyLodCell(entries, geometry, geometry, geometry, fade)
const parent = new d.Group()
parent.add(lod)
const inspect = (x, y = 2.6, z = 0) => {
  camera.position.set(x, y, z); camera.updateMatrixWorld(); parent.updateMatrixWorld(true); lod.update(camera)
  const level = lod.getCurrentLevel()
  if (level !== 0) return { level }
  return { level, counts: lod.levels[0].object.children.map(m => m.count) }
}
assert.deepEqual(inspect(0), { level: 0, counts: [1, 2, 1] })
assert.deepEqual(inspect(18), { level: 0, counts: [2, 2, 1] })
assert.deepEqual(inspect(400), { level: 2 })
assert.deepEqual(inspect(0), { level: 0, counts: [1, 2, 1] })
// 親の回転・非一様拡大・せん断でも、世界座標の距離を使う。
parent.matrixAutoUpdate = false
parent.matrix.set(2, 0.3, 0, 50, 0, 1, 0, 0, 0, 0, 1, 10, 0, 0, 0, 1)
parent.matrixWorldNeedsUpdate = true
const transformed = inspect(50.78, 2.6, 10)
assert.equal(transformed.level, 0)
assert.equal(transformed.counts[0], 1)
const two = d.createCanopyFadeMaterials(base, base, base, cameraPosition, 18, false)
assert.equal(two.anchorHeight, 0)
const local = d.createCanopyFadeMaterials(base, base, base, cameraPosition, 38, false, 380, 2.6, 60, undefined, true)
const localShader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <alphatest_fragment>' }
local.near.surface.onBeforeCompile(localShader, {})
assert.match(localShader.vertexShader, /canopyAnchor = instanceMatrix/)
assert.doesNotMatch(localShader.vertexShader, /modelMatrix \* instanceMatrix/)
assert.notEqual(local.near.surface.customProgramCacheKey(), fade.near.surface.customProgramCacheKey())
const noDetail = d.createFadingCanopyLodCell(entries, undefined, geometry, geometry, two)
assert.equal(noDetail.levels[0].object.children.length, 2)
// 大区画の中心から遠くても、端の樹木が表示距離内なら除外しない。
const bounded = d.createFadingCanopyLodCell([0, 200].map(x => ({
  matrix: new d.Matrix4().makeTranslation(x, 0, 0),
})), geometry, geometry, geometry, fade)
const hierarchy = d.createDistanceLodHierarchy([bounded], 500)
const root = new d.Group()
root.add(hierarchy)
const outer = hierarchy.children[0]
const checkOuter = x => {
  camera.position.set(x, 2.6, 0); camera.updateMatrixWorld(); root.updateMatrixWorld(true); outer.update(camera)
  return outer.getCurrentLevel()
}
assert.equal(checkOuter(350), 0)
assert.equal(checkOuter(500), 1)
root.scale.set(3, 1, 1)
assert.equal(checkOuter(750), 0)
assert.equal(checkOuter(1000), 1)
d.disposeDistanceLodHierarchy(hierarchy)
d.disposeCanopyFadeMaterials(two); d.disposeCanopyFadeMaterials(fade); d.disposeCanopyFadeMaterials(local)
geometry.dispose(); base.dispose()
console.log('樹冠フェード検証成功: 距離帯、材質、影、区画、親変換、表示距離')
