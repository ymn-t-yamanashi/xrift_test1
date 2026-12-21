import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './aerialCanopy'; export * from './canopyCrownWidths';
    export * from './aerialCanopyData'; export * from './outerCanopyData';
    export { isTreeClearOfUtilityLines } from './utilityLines'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
assert.equal(d.AERIAL_CROWN_RADII_DM.length, d.AERIAL_CANOPY_CANDIDATES.length)
assert.equal(d.OUTER_CROWN_RADII_DM.length, d.OUTER_CANOPY_CANDIDATES.length)
assert.equal(d.getCanopyCrownWidthFactor(0), 1)
assert.ok(d.getCanopyCrownWidthFactor(12) < d.getCanopyCrownWidthFactor(20))
// 横幅だけを広げても、低い架空設備との高さ判定を変えない。
const pole = { poles: [{ base: [0, 0, 0], height: 2 }], spans: [] }
assert.equal(d.isTreeClearOfUtilityLines(4, 0, 0, 2, pole, 4), false)
for (const [candidates, radii, trees] of [
  [d.AERIAL_CANOPY_CANDIDATES, d.AERIAL_CROWN_RADII_DM, d.createAerialCanopyTrees(() => true)],
  [d.OUTER_CANOPY_CANDIDATES, d.OUTER_CROWN_RADII_DM, d.createOuterCanopyTrees(() => true)],
]) {
  const index = new Map(candidates.map(([s, u], i) => [s + ':' + u, i]))
  assert.equal(index.size, candidates.length)
  assert.ok(radii.filter(r => r > 0).length > candidates.length / 2)
  assert.ok(radii.every(r => r === 0 || (Number.isInteger(r) && r >= 12 && r <= 45)))
  assert.ok(new Set(trees.map(t => t.crownWidthFactor)).size >= 8)
  for (const tree of trees) {
    const i = index.get(tree.station + ':' + tree.offset)
    assert.notEqual(i, undefined)
    const factor = d.getCanopyCrownWidthFactor(radii[i])
    assert.equal(tree.crownWidthFactor, factor)
    assert.ok(factor >= 0.88 && factor <= 1.18)
    const original = d.getCanopyTreeScale(tree.scale, 1, 0.95, 0.9, 1.1)
    const corrected = d.getCanopyTreeScale(tree.scale, factor, 0.95, 0.9, 1.1)
    assert.equal(corrected[1], original[1], '樹高が変化しています')
    assert.ok(Math.abs(corrected[0] - original[0] * factor) < 1e-10)
    assert.ok(Math.abs(corrected[2] - original[2] * factor) < 1e-10)
  }
}
console.log('樹冠幅検証成功: 画像の明部半径の対応・補正範囲・樹高維持')
