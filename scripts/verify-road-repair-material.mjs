import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadRepairs'; export * from './roadRepairMaterial';
    export * from './roadMesh'; export * from './roadMeshSampling';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export { ShaderLib, Texture } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const road = m.createRoadGeometry(m.ROAD_RENDER_POINTS, m.getRoadMeshSampleIndices(m.ROAD_RENDER_POINTS))
const repairs = m.createRoadRepairFaces(), cracks = m.createRoadCrackFaces(repairs)
for (const [faces, expected] of [
  [repairs, [0.76, 0.88, 1.08]], [cracks, [1.08]],
]) {
  const geometry = m.createRoadRepairGeometry(road, faces)
  const roughness = geometry.getAttribute('damageRoughness')
  assert.equal(roughness.count, geometry.getAttribute('position').count)
  const values = new Set(Array.from(roughness.array, n => Math.round(n * 100) / 100))
  assert.deepEqual([...values].sort(), expected.sort())
  geometry.dispose()
}
const texture = new m.Texture()
const material = m.createRoadRepairMaterial(texture, texture, texture)
const shader = { vertexShader: m.ShaderLib.standard.vertexShader, fragmentShader: m.ShaderLib.standard.fragmentShader }
material.onBeforeCompile(shader)
assert.match(shader.vertexShader, /attribute float damageRoughness/)
assert.match(shader.vertexShader, /vDamageRoughness = damageRoughness/)
assert.match(shader.fragmentShader, /roughnessFactor = clamp\(roughnessFactor \* vDamageRoughness/)
assert.equal(material.map, texture)
assert.equal(material.normalMap, texture)
assert.equal(material.roughnessMap, texture)
assert.equal(material.polygonOffset, true)
material.dispose(); texture.dispose(); road.dispose()
console.log('補修材の粗さ・ひび・共有テクスチャ・シェーダーを検証成功')
