import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './vegetationGroundTint'; export * from './vegetationMap';
    export * from './distantForestCanopy'; export * from './routeSpatialIndex';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export { BufferGeometry, Float32BufferAttribute, Color } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const neutral = [1, 1, 1, 1]
assert.deepEqual(d.getVegetationCanopyAppearance(-141, 0), neutral)
assert.deepEqual(d.getVegetationCanopyAppearance(2640, 0), neutral)
const route = d.createRouteSegmentIndex(d.ROAD_RENDER_POINTS), found = new Map(), meshSamples = new Map()
const names = [null, 'pine', 'plantation', 'evergreen', 'deciduous']
for (let z = -208; z < 2050; z += 28) for (let x = -128; x < 2630; x += 28) {
  const appearance = d.getVegetationCanopyAppearance(x, z)
  for (const value of appearance) assert.ok(Number.isFinite(value) && value >= 0.74 && value <= 1.21)
  const code = d.CANOPY_COMMUNITY_APPEARANCE.findIndex(p => p.every((v, i) => Math.abs(v - appearance[i]) < 1e-8))
  if (code <= 0 || d.getForestCommunity(x, z, 4) !== names[code]) continue
  if (!found.has(code)) found.set(code, [x, z])
  if (!meshSamples.has(code) && d.getDistantForestCoverage(x, z) >= 0.95) {
    const distance = d.getNearestRouteProjection(x, z, d.ROAD_RENDER_POINTS, route).nearestDistance
    if (distance >= 450 && distance < 1900) meshSamples.set(code, [x, z])
  }
}
assert.equal(found.size, 4, '植生群落の色と起伏がすべて見つかりません')
for (let x = -136; x < 2638; x += 11) {
  const a = d.getVegetationCanopyAppearance(x - 0.00001, 700)
  const b = d.getVegetationCanopyAppearance(x + 0.00001, 700)
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.00001, '林冠色の境界が不連続です'))
}
// 実際の林冠メッシュにも群落色が使われることを照合する。
let checked = 0
for (const [code, [x, z]] of meshSamples) {
  const surface = new d.BufferGeometry()
  surface.setAttribute('position', new d.Float32BufferAttribute([x, 20, z, x, 20, z + 1, x + 1, 20, z], 3))
  surface.setIndex([0, 1, 2])
  const canopy = d.createDistantForestCanopy(surface, d.ROAD_RENDER_POINTS, 1)
  const p = canopy.getAttribute('position'), color = canopy.getAttribute('color'), base = new d.Color('#49643a')
  assert.ok(canopy.index.count > 0)
  for (let i = 0; i < p.count; i++) {
    const a = d.getVegetationCanopyAppearance(p.getX(i), p.getZ(i))
    assert.ok(Math.abs(color.getX(i) / color.getY(i) - base.r / base.g * a[0] / a[1]) < 1e-5)
    assert.ok(p.getY(i) > 20 && p.getY(i) < 32)
  }
  checked++
  canopy.dispose(); surface.dispose()
}
assert.ok(checked > 0, '林冠メッシュを照合できません')
console.log(`林冠群落検証成功 4群落・描画面${checked}件 / 境界補間`)
