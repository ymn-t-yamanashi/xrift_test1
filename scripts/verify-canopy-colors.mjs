import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
    export * from './canopyColorData'
    export * from './aerialCanopyData'
    export * from './outerCanopyData'
    export * from './aerialCanopy'
    export * from './vegetationAppearance'
    export { Color } from 'three'
  ` }, bundle: true, platform: 'node', format: 'esm', write: false,
})
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
let changed = 0, placed = 0
for (const [candidates, colors, create] of [
  [d.AERIAL_CANOPY_CANDIDATES, d.AERIAL_CANOPY_COLOR, d.createAerialCanopyTrees],
  [d.OUTER_CANOPY_CANDIDATES, d.OUTER_CANOPY_COLOR, d.createOuterCanopyTrees],
]) {
  assert.equal(colors.length, candidates.length)
  const expected = new Map(candidates.map(([s, u], i) => [`${s}:${u}`, colors[i]]))
  for (const packed of colors) {
    assert.ok(Number.isInteger(packed) && (packed === 0 ||
      (packed >> 4 >= 1 && packed >> 4 <= 15 && (packed & 15) >= 1 && (packed & 15) <= 15)))
    if (!packed) continue
    for (const species of ['conifer', 'broadleaf']) {
      const base = d.getForestCanopyColor('evergreen', species, 0.5, 0.5).getHSL({})
      const tinted = d.getForestCanopyColor('evergreen', species, 0.5, 0.5, packed).getHSL({})
      assert.ok(Math.abs(tinted.h - base.h) <= 0.017501 && Math.abs(tinted.l - base.l) <= 0.035001)
      assert.ok(Math.abs(tinted.h - base.h - ((packed >> 4) - 8) * 0.0025) < 1e-6)
      assert.ok(Math.abs(tinted.l - base.l - ((packed & 15) - 8) * 0.005) < 1e-6)
    }
    changed++
  }
  for (const tree of create(() => true)) {
    assert.equal(tree.canopyTint, expected.get(`${tree.station}:${tree.offset}`))
    placed++
  }
}
assert.ok(changed > 1000 && placed > 1000)
console.log(`樹冠色検証成功: 補正${changed}候補 / 配置${placed}点 / 色相・明度の上限と候補対応`)
