import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export { createTreeWoodGeometry } from './forestGeometry'
    export { createCanopyLodCell, disposeCanopyLodCell } from './canopyLod'
    export { Matrix4, MeshStandardMaterial, PerspectiveCamera } from 'three'
  ` }, bundle: true, platform: 'node', format: 'esm', write: false,
})
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
for (const broadleaf of [false, true]) {
  const detailed = d.createTreeWoodGeometry(broadleaf, false, true)
  const standard = d.createTreeWoodGeometry(broadleaf)
  const distant = d.createTreeWoodGeometry(broadleaf, true)
  const p = detailed.getAttribute('position'), n = detailed.getAttribute('normal'), uv = detailed.getAttribute('uv')
  const stride = 31, rings = 10
  assert.ok(p.count >= stride * rings && p.getY(0) < -1)
  assert.ok([...p.array, ...n.array, ...uv.array].every(Number.isFinite))
  const radius = (ring, side, cx = 0, cz = 0) => {
    const i = ring * stride + side
    return Math.hypot(p.getX(i) - cx, p.getZ(i) - cz)
  }
  const ground = Array.from({ length: 30 }, (_, i) => radius(3, i, 0.009, -0.003))
  const upper = Array.from({ length: 30 }, (_, i) => radius(7, i, 0.03, 0.025))
  assert.ok(Math.max(...ground) - Math.min(...ground) > (broadleaf ? 0.065 : 0.04), '根張りの起伏')
  assert.ok(Math.max(...upper) - Math.min(...upper) < 0.02, '幹上部の形状')
  for (let ring = 0; ring < rings; ring++) {
    const first = ring * stride, last = first + 30
    for (const attr of [p, n]) for (const axis of ['getX', 'getY', 'getZ'])
      assert.ok(Math.abs(attr[axis](first) - attr[axis](last)) < 1e-5, '樹皮の継ぎ目')
    assert.equal(uv.getX(first), 0); assert.equal(uv.getX(last), 1)
    for (let side = 0; side < 30; side++) {
      const i = first + side
      assert.ok(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.99, '法線')
    }
  }
  assert.ok(distant.index.count < standard.index.count && standard.index.count < detailed.index.count)
  const material = new d.MeshStandardMaterial()
  const lod = d.createCanopyLodCell([0, 50].map(x => ({ matrix: new d.Matrix4().makeTranslation(x, 0, 0) })),
    standard, distant, material, detailed, material, undefined, true, 40, 120, true, true)
  lod.updateMatrixWorld(true)
  const camera = new d.PerspectiveCamera()
  for (const x of [0, 50]) {
    camera.position.set(x, 2.6, 0); camera.updateMatrixWorld(true); lod.update(camera)
    const [nearDetail, normal, far] = lod.levels[0].object.children
    assert.equal(nearDetail.count, 1, '近接した幹の詳細形状')
    assert.equal(normal.count + far.count, 1, 'もう一方の幹の保持')
  }
  camera.position.set(300, 0, 0); camera.updateMatrixWorld(true); lod.update(camera)
  assert.equal(lod.getCurrentLevel(), 2, '遠距離の幹')
  d.disposeCanopyLodCell(lod); material.dispose()
  console.log(`${broadleaf ? '広葉樹' : '針葉樹'}の根張り / 地表断面半径 ${Math.min(...ground).toFixed(3)}〜${Math.max(...ground).toFixed(3)} / ${detailed.index.count / 3}面`)
  detailed.dispose(); standard.dispose(); distant.dispose()
}
