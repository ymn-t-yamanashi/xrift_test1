import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './coniferDetail'
      export * from './forestGeometry'
      export * from './canopyLod'
      export { Matrix4, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const detailed = d.createDetailedConiferCanopyGeometry()
const far = d.createDistantConiferCanopyGeometry()
const triangles = (g) => (g.index?.count ?? g.getAttribute('position').count) / 3
assert.ok(triangles(detailed) <= 1650 && triangles(detailed) > triangles(far) * 3)
for (const geometry of [detailed, far]) {
  const count = geometry.getAttribute('position').count
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const attribute = geometry.getAttribute(name)
    assert.equal(attribute.count, count)
    assert.ok(attribute.array.every(Number.isFinite))
  }
  geometry.computeBoundingBox()
}
assert.ok(detailed.boundingBox.min.y > 0.45 && detailed.boundingBox.max.y <= 4.1)
assert.ok(detailed.boundingBox.max.x < 1.3 && detailed.boundingBox.min.x > -1.3)
const detailPositions = detailed.getAttribute('position')
for (const height of [1.36, 1.985, 2.62, 3.25]) {
  const sectors = new Set()
  for (let i = 0; i < detailPositions.count; i++) {
    const x = detailPositions.getX(i), y = detailPositions.getY(i), z = detailPositions.getZ(i)
    const radius = Math.hypot(x, z)
    if (Math.abs(y - height) < 0.18 && radius > 0.10) {
      sectors.add(Math.floor((Math.atan2(z, x) + Math.PI) / (Math.PI * 2) * 8) % 8)
    }
  }
  assert.ok(sectors.size >= 6, `樹冠の高さ ${height}m で枝葉の方向が偏っています`)
}
const farPositions = far.getAttribute('position')
assert.equal(triangles(far), 160, '遠景樹冠の描画予算が変わっています')
for (let tier = 0; tier < 5; tier++) {
  const start = (1 + tier * 2) * 9
  for (let ring = 0; ring < 2; ring++) {
    const first = start + ring * 9, last = first + 8
    assert.ok(Math.hypot(farPositions.getX(first) - farPositions.getX(last),
      farPositions.getY(first) - farPositions.getY(last), farPositions.getZ(first) - farPositions.getZ(last)) < 1e-6,
    '遠景樹冠の周期境界が開いています')
  }
  const tips = Array.from({ length: 8 }, (_, i) => farPositions.getY(start + i))
  assert.ok(Math.max(...tips) - Math.min(...tips) > 0.035, '枝先の高さが均一です')
}
const nearMaterial = new d.MeshStandardMaterial({ alphaTest: 0.32, side: 2 })
const farMaterial = new d.MeshStandardMaterial()
const lod = d.createCanopyLodCell([{ matrix: new d.Matrix4() }], detailed, far, nearMaterial, undefined, undefined, farMaterial)
assert.equal(lod.levels[0].object.material, nearMaterial)
assert.equal(lod.levels[1].object.material, farMaterial)
lod.updateMatrixWorld(true)
const camera = new d.PerspectiveCamera()
camera.position.set(lod.levels[1].distance + 1, 0, 0)
camera.updateMatrixWorld(true)
lod.update(camera)
assert.equal(lod.getCurrentLevel(), 1)
d.disposeCanopyLodCell(lod)
for (const resource of [detailed, far, nearMaterial, farMaterial]) resource.dispose()
console.log(`針葉樹の枝先検証成功: ${triangles(detailed)}→${triangles(far)}三角形 / 透過材質と遠距離切替`)
