import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './roadLeafLitter'; export { getRoadCrossfallHeight, getRoadCrossfallSlope } from './roadCrossfall'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance } from './constants'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const geometry = data.createFallenLeafGeometry()
for (const attribute of ['position', 'normal', 'color']) {
  assert.ok([...geometry.getAttribute(attribute).array].every(Number.isFinite), attribute)
}
assert.equal(geometry.getIndex().count / 3, 18)
geometry.computeBoundingBox()
assert.ok(geometry.boundingBox.max.y < 0.02)
geometry.dispose()
const leaves = data.createRoadLeafLitter(data.ROAD_RENDER_POINTS)
assert.deepEqual(leaves, data.createRoadLeafLitter(data.ROAD_RENDER_POINTS), '配置が再現できません')
assert.ok(leaves.length > 200 && leaves.length < 1000)
for (const section of data.LEAF_LITTER_SECTIONS) {
  for (const side of [-1, 1]) {
    const subset = leaves.filter((l) => l.side === side && l.distanceMeters >= section.fromMeters
      && l.distanceMeters <= section.toMeters)
    assert.ok(subset.length > 20, '区間の片側に落ち葉がありません')
  }
}
for (const leaf of leaves) {
  const { distanceMeters: d, side, insetMeters: inset, position, heading, grade, scale } = leaf
  assert.ok(data.LEAF_LITTER_SECTIONS.some((s) => d >= s.fromMeters && d <= s.toMeters))
  assert.ok(inset - 0.072 * scale > 0.04 && inset + 0.072 * scale < 0.64, '舗装端や白線に重なります')
  const p = data.getRoadRenderPointAtDistance(d, data.ROAD_RENDER_POINTS)
  const offset = data.getRoadSurfaceWidthAtDistance(d) / 2 - inset
  assert.ok(Math.abs(position[0] - (p.x - Math.cos(heading) * offset * side)) < 1e-6)
  assert.ok(Math.abs(position[2] - (p.z + Math.sin(heading) * offset * side)) < 1e-6)
  assert.ok(Math.abs(position[1] - p.y - data.getRoadCrossfallHeight(offset * side, d) - 0.023) < 1e-6, '舗装面から浮いています')
  assert.equal(leaf.crossGrade, data.getRoadCrossfallSlope(offset * side, d))
  assert.ok(Number.isFinite(grade) && Math.abs(grade) < 0.2)
}
console.log(`落ち葉検証成功: ${leaves.length}枚 / 18三角形の共有形状 / 舗装端・勾配・再現性`)
