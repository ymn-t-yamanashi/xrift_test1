import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './shizuokaCanopyHeights'; export * from './aerialCanopy';
    export * from './aerialCanopyData'; export * from './outerCanopyData'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
for (const [candidates, heights, create] of [
  [d.AERIAL_CANOPY_CANDIDATES, d.AERIAL_CANOPY_HEIGHTS_DM, d.createAerialCanopyTrees],
  [d.OUTER_CANOPY_CANDIDATES, d.OUTER_CANOPY_HEIGHTS_DM, d.createOuterCanopyTrees],
]) {
  assert.equal(heights.length, candidates.length)
  assert.ok(heights.filter(h => h > 0).length > candidates.length * 0.2)
  assert.ok(heights.every(h => Number.isInteger(h) && (h === 0 || h >= 30 && h <= 280)))
  const byPosition = new Map(candidates.map(([s, offset], i) => [`${s}:${offset}`, heights[i]]))
  for (const tree of create(() => true)) {
    assert.equal(tree.heightDm, byPosition.get(`${tree.station}:${tree.offset}`))
    for (const factor of [0.82, 1, 1.23]) {
      const scale = tree.scale * factor
      const corrected = d.getCanopyTreeHeightScale(scale, tree.species, tree.heightDm)
      assert.ok(corrected >= scale * 0.829999 && corrected <= scale * 1.680001)
      if (!tree.heightDm) assert.equal(corrected, scale)
      else {
        const height = tree.species === 'conifer' ? 4.08 : 3.30
        const target = tree.heightDm / 10
        assert.ok(Math.abs(corrected * height - target) <= Math.abs(scale * height - target) + 1e-8)
      }
      const before = d.getCanopyTreeScale(scale, tree.crownWidthFactor)
      const after = d.getCanopyTreeScale(scale, tree.crownWidthFactor, 1, 1, corrected / scale)
      assert.equal(before[0], after[0])
      assert.equal(before[2], after[2])
    }
  }
  console.log(`樹冠高検証成功: ${heights.filter(h => h > 0).length}/${heights.length} 候補`)
}
