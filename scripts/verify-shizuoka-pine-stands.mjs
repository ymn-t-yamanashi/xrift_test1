import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './vegetationMap'
      export * from './shizuokaPineStands'
      export * from './shizuokaPineData'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
assert.ok(d.SHIZUOKA_PINE_STANDS.length > 0)
assert.equal(d.isShizuokaPineStand(NaN, 0), false)
assert.equal(d.isShizuokaPineStand(-10000, -10000), false)
let changed = 0, retained = 0, nonForest = 0
for (let x = -140; x <= 2640; x += 10) {
  for (let z = -220; z <= 2060; z += 10) {
    const area = d.VEGETATION_AREAS.find(a => d.isInsideVegetationArea(x, z, a, 3))
    if (!area || !d.isShizuokaPineStand(x, z)) continue
    const community = d.getForestCommunity(x, z)
    if (area.polygon[0] === 'C') {
      assert.equal(community, 'pine')
      if (area.legend === 'アカマツ群落（VII）') retained++
      else changed++
    } else {
      assert.notEqual(community, 'pine')
      nonForest++
    }
  }
}
assert.ok(changed > 0, '既存の針葉樹区画で表示が変わる地点がありません')
console.log(`アカマツ区画照合成功 変更${changed}地点、既存一致${retained}地点、対象外${nonForest}地点（10m格子）`)
