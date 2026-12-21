import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './vegetationData'
      export * from './vegetationMap'
      export * from './vegetationAppearance'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
assert.equal(d.VEGETATION_LEGEND_NAMES.length, d.VEGETATION_POLYGONS.length)
const expected = new Map([
  ['アカマツ群落（VII）', 'pine'], ['スギ・ヒノキ・サワラ植林', 'plantation'],
  ['シイ・カシ二次林', 'evergreen'], ['ミミズバイ－スダジイ群集', 'evergreen'],
  ['イノデ－タブノキ群集', 'evergreen'], ['コナラ群落（VII）', 'deciduous'],
])
const found = new Set()
for (const area of d.VEGETATION_AREAS) {
  const community = expected.get(area.legend)
  if (!community || found.has(area.legend)) continue
  for (let i = 1; i < 20 && !found.has(area.legend); i++) {
    for (let j = 1; j < 20; j++) {
      const x = area.minX + (area.maxX - area.minX) * i / 20
      const z = area.minZ + (area.maxZ - area.minZ) * j / 20
      if (x < -140 || x > 2640 || z < -220 || z > 2060 || !d.isInsideVegetationArea(x, z, area, 3)) continue
      if (d.getForestCommunity(x, z) !== community) continue
      found.add(area.legend)
      break
    }
  }
}
assert.equal(found.size, expected.size, `未検証の凡例: ${[...expected.keys()].filter(k => !found.has(k))}`)
assert.equal(d.getForestCommunity(-10000, -10000), null)
for (const [species, communities] of [
  ['conifer', ['pine', 'plantation']], ['broadleaf', ['evergreen', 'deciduous']],
]) {
  const colors = [null, ...communities].map(c => d.getForestCanopyColor(c, species, 0.5, 0.5).getHexString())
  assert.equal(new Set(colors).size, colors.length)
}
assert.equal(d.getDistantForestTint(null, 0.8).r, 0.8)
assert.notEqual(d.getDistantForestTint('pine', 0.8).r, d.getDistantForestTint('plantation', 0.8).r)
console.log(`森林群落の検証成功: ${found.size}凡例`)
