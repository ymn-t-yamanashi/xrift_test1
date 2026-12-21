import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `export * from './buildingRooftop'; export { getMappedBuildingSites } from './mappedBuildings'`,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { getBuildingRooftopEquipment: layout, getMappedBuildingSites } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const rectangle = [[0, 0], [20, 0], [20, 12], [0, 12]]
const outline = [[0, 0], [24, 0], [24, 16], [0, 16]]
const equipment = layout(outline, ['401'], 384, 12, 4)
assert.equal(equipment.length, 3)
assert.deepEqual(equipment.map(e => e.kind), ['stair', 'vent', 'vent'])
assert.deepEqual(layout(outline, ['411'], 384, 12, 4), [])
assert.deepEqual(layout(outline, ['461'], 384, 12, 4), [])
assert.deepEqual(layout(outline, ['401'], 384, 12, 1), [])
assert.deepEqual(layout(rectangle, ['401'], 240, 12, 4), [])
assert.deepEqual(layout(outline, ['401'], 384, 12, 4), equipment)

const rotate = ([x, z]) => [120 + x * Math.cos(0.7) - z * Math.sin(0.7), -80 + x * Math.sin(0.7) + z * Math.cos(0.7)]
const rotated = layout(outline.map(rotate), ['401'], 384, 12, 4)
assert.equal(rotated.length, 3)
for (let i = 0; i < equipment.length; i++) for (let j = 0; j < 4; j++) {
  const expected = rotate(equipment[i].corners[j]), actual = rotated[i].corners[j]
  assert.ok(Math.hypot(expected[0] - actual[0], expected[1] - actual[1]) < 1e-8)
}
// 中央に切り欠きのある屋根には階段室を置かない。
const concave = [[0, 0], [24, 0], [24, 16], [14, 16], [14, 6], [10, 6], [10, 16], [0, 16]]
assert.deepEqual(layout(concave, ['401'], 344, 12, 4), [])
const sites = getMappedBuildingSites().filter(s => s.source === 'plateau')
let buildings = 0, units = 0
for (const site of sites) {
  const items = layout(site.outline, site.usages, site.area, site.heightMeters, site.floors)
  if (items.length) buildings++
  units += items.length
  for (const item of items) {
    assert.ok(item.height > 0 && item.height <= 1.8)
    for (const [x, z] of item.corners) {
      let inside = false
      for (let i = 0, j = site.outline.length - 1; i < site.outline.length; j = i++) {
        const [ax, az] = site.outline[i], [bx, bz] = site.outline[j]
        if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
      }
      assert.ok(inside, `建物 ${site.id} の屋根外に設備があります`)
    }
  }
}
assert.ok(buildings > 0 && units >= buildings)
console.log(`屋上設備検証完了: ${buildings}棟、推定設備${units}基`)
