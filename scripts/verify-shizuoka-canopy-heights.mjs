import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './shizuokaCanopyHeights'; export * from './aerialCanopy';
    export * from './aerialCanopyData'; export * from './outerCanopyData'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
for (const [candidates, heights, confidence, create] of [
  [d.AERIAL_CANOPY_CANDIDATES, d.AERIAL_CANOPY_HEIGHTS_DM, d.AERIAL_CANOPY_CONFIDENCE_PERCENT, d.createAerialCanopyTrees],
  [d.OUTER_CANOPY_CANDIDATES, d.OUTER_CANOPY_HEIGHTS_DM, d.OUTER_CANOPY_CONFIDENCE_PERCENT, d.createOuterCanopyTrees],
]) {
  assert.equal(heights.length, candidates.length)
  assert.equal(confidence.length, candidates.length)
  assert.ok(confidence.every((v, i) => Number.isInteger(v) && v >= 0 && v <= 100 && (heights[i] || v === 0)))
  assert.ok(heights.filter(h => h > 0).length > candidates.length * 0.2)
  assert.ok(heights.every(h => Number.isInteger(h) && (h === 0 || h >= 30 && h <= 280)))
  const byPosition = new Map(candidates.map(([s, offset], i) => [`${s}:${offset}`, heights[i]]))
  const confidenceByPosition = new Map(candidates.map(([s, offset], i) => [`${s}:${offset}`, confidence[i]]))
  let improved = 0
  let beforeTotal = 0, afterTotal = 0, comparisons = 0
  for (const tree of create(() => true)) {
    assert.equal(tree.heightDm, byPosition.get(`${tree.station}:${tree.offset}`))
    assert.equal(tree.heightConfidence, confidenceByPosition.get(`${tree.station}:${tree.offset}`))
    for (const factor of [0.82, 1, 1.23]) {
      const scale = tree.scale * factor
      const legacy = d.getCanopyTreeHeightScale(scale, tree.species, tree.heightDm)
      const corrected = d.getCanopyTreeHeightScale(scale, tree.species, tree.heightDm, tree.heightConfidence)
      assert.ok(corrected >= scale * 0.809999 && corrected <= scale * 2.425001)
      if (!tree.heightDm) assert.equal(corrected, scale)
      else {
        const height = tree.species === 'conifer' ? 4.08 : 3.30
        const target = tree.heightDm / 10
        assert.ok(Math.abs(corrected * height - target) <= Math.abs(scale * height - target) + 1e-8)
        const beforeError = Math.abs(legacy * height - target)
        const afterError = Math.abs(corrected * height - target)
        assert.ok(afterError <= beforeError + 1e-8)
        if (afterError < beforeError - 0.1) improved++
        beforeTotal += beforeError
        afterTotal += afterError
        comparisons++
      }
      const before = d.getCanopyTreeScale(scale, tree.crownWidthFactor)
      const after = d.getCanopyTreeScale(scale, tree.crownWidthFactor, 1, 1, corrected / scale)
      assert.equal(before[0], after[0])
      assert.equal(before[2], after[2])
    }
  }
  assert.ok(improved > 100, '点群の分布を使った樹冠高の補正が不足しています')
  console.log(`樹冠高検証成功: ${heights.filter(h => h > 0).length}/${heights.length} 候補 / 推定高との差 ${(beforeTotal / comparisons).toFixed(2)}→${(afterTotal / comparisons).toFixed(2)}m`)
}
