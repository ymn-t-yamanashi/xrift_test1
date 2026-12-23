import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
const bundle = await build({ stdin: {
  contents: `export * from './mobileGraphics'; export { BufferGeometry, Float32BufferAttribute, Vector3, Mesh,
    MeshStandardMaterial, DataTexture, Group, RGBAFormat, InstancedMesh, Matrix4, BoxGeometry, MeshBasicMaterial, Color } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
assert.equal(d.usesBudgetGraphics(), true)
assert.equal(d.usesBudgetGraphics('mobile'), true)
assert.equal(d.usesBudgetGraphics('full'), false)
const route = [{ x: -100, y: 0, z: 0, distanceMeters: 0 }, { x: 100, y: 0, z: 0, distanceMeters: 200 }]
const grid = { minX: -100, minZ: -100, stepX: 2, stepZ: 2, cellsX: 100, cellsZ: 100 }
const terrain = (height) => {
  const p = [], indices = []
  for (let z = 0; z <= 100; z++) for (let x = 0; x <= 100; x++) p.push(-100 + x * 2, height(-100 + x * 2, -100 + z * 2), -100 + z * 2)
  for (let z = 0; z < 100; z++) for (let x = 0; x < 100; x++) {
    const a = z * 101 + x; indices.push(a, a + 101, a + 1, a + 1, a + 101, a + 102)
  }
  const g = new d.BufferGeometry()
  g.setAttribute('position', new d.Float32BufferAttribute(p, 3)); g.setIndex(indices); g.computeVertexNormals()
  return g
}
const flat = terrain(() => 0), ridge = terrain((_, z) => z >= 26 && z <= 70 ? 30 : 0)
const bounds = { min: new d.Vector3(-3, 0, 96), max: new d.Vector3(3, 2, 99) }
const camera = new d.Vector3(0, 2, 0), occlusion = d.createRoadOcclusion(ridge, route, grid)
assert.equal(d.createRoadOcclusion(flat, route, grid)(camera, bounds), false)
assert.equal(occlusion(camera, bounds), true)
assert.equal(occlusion(new d.Vector3(0, 20, 0), bounds), false)
assert.equal(occlusion(new d.Vector3(0, -30, 0), bounds), false)
assert.equal(occlusion(new d.Vector3(0, 2, -20), bounds), false)
assert.equal(occlusion(camera, { min: new d.Vector3(-2, 0, 20), max: new d.Vector3(2, 2, 24) }), false)
const sparse = new d.BufferGeometry()
sparse.setAttribute('position', new d.Float32BufferAttribute([0,0,0, 1,0,0, 2,0,0, 3,0,0, 4,0,0], 3))
sparse.setIndex([1, 3, 4]); sparse.addGroup(0, 3, 0)
const compact = d.compactGeometry(sparse)
assert.equal(compact.getAttribute('position').count, 3)
assert.deepEqual([...compact.index.array], [0, 1, 2])
assert.equal(compact.groups.length, 1)
const packedSource = new d.BufferGeometry()
packedSource.setAttribute('position', new d.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0], 3))
packedSource.setAttribute('normal', new d.Float32BufferAttribute([0,1,0, 0.3,0.9,0, -0.4,0.6,0], 3))
packedSource.setAttribute('color', new d.Float32BufferAttribute([1.2,0.3,0.1, 0.2,0.4,0.6, 0.7,0.8,0.9], 3))
packedSource.setIndex([0, 1, 2])
const packed = d.compactGeometry(packedSource)
assert.equal(packed.getAttribute('normal').normalized, true)
assert.equal(packed.getAttribute('color').isFloat16BufferAttribute, true)
assert.ok(Math.abs(packed.getAttribute('normal').getX(1) - 0.3) < 0.005)
assert.ok(Math.abs(packed.getAttribute('color').getX(0) - 1.2) < 0.001)
packed.dispose(); packedSource.dispose(); compact.dispose()
const texture = new d.DataTexture(new Uint8Array(256 * 256 * 4).fill(100), 256, 256, d.RGBAFormat)
const auxiliary = new d.DataTexture(new Uint8Array(4), 1, 1)
const atlas = new d.DataTexture(new Uint8Array(256 * 256 * 4), 256, 256, d.RGBAFormat)
atlas.name = 'distance-post-atlas'
const material = new d.MeshStandardMaterial({ map: texture, normalMap: auxiliary })
const root = new d.Group(), mesh = new d.InstancedMesh(sparse, material, 2)
root.add(mesh)
const atlasMaterial = new d.MeshBasicMaterial({ map: atlas })
root.add(new d.Mesh(sparse, atlasMaterial))
const prepared = d.prepareMobileGraphics(root)
assert.equal(texture.image.width, 128); assert.equal(texture.image.height, 128)
assert.equal(atlas.image.width, 256, '距離標の文字画像を維持')
assert.equal(material.normalMap, null); assert.equal(mesh.castShadow, false)
assert.equal(d.getMobileGraphicsEstimate().instanceBytes, 128)
assert.ok(prepared.estimatedStaticBytes > 0 && prepared.estimatedStaticBytes <= d.MOBILE_WORLD_GPU_BUDGET_BYTES)
prepared.dispose(); assert.equal(d.getMobileGraphicsEstimate(), undefined)
const gap = terrain((x, z) => z >= 26 && z <= 70 && Math.abs(x) > 5 ? 30 : 0)
assert.equal(d.createRoadOcclusion(gap, route, grid)(camera, bounds), false, '尾根の隙間を通る視線を保持')
for (const g of [flat, ridge, gap, sparse]) g.dispose()
texture.dispose(); auxiliary.dispose(); material.dispose(); atlas.dispose(); atlasMaterial.dispose()
console.log('モバイル描画検証成功: 道路形状・遮蔽・頂点圧縮・テクスチャ・メモリ予算')
