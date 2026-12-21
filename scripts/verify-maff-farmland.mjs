import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const contents = `
  export * from './farmland'
  export * from './farmlandData'
  export { createForestInfill } from './forestInfill'
  export { createWoodlandTrees } from './woodland'
  export { createRouteSegmentIndex } from './routeSpatialIndex'
  export { ROAD_RENDER_POINTS } from './roadGeometry'
`
async function load(withoutFields = false) {
  const bundle = await build({
    stdin: { contents, resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname },
    plugins: withoutFields ? [{
      name: '農地なしの比較',
      setup(plugin) {
        plugin.onLoad({ filter: /\/farmland\.ts$/ }, () => ({
          contents: 'export const getFarmlandInfluence = () => 0', loader: 'ts',
        }))
      },
    }] : [],
    bundle: true, format: 'esm', platform: 'node', write: false,
  })
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
}
const d = await load()
assert.ok(d.FARMLAND_POLYGONS.length > 100)
assert.equal(d.getFarmlandInfluence(1e6, 1e6), 0)

function insideRing(ring, x, z) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j].map(v => v / 2), [bx, bz] = ring[i].map(v => v / 2)
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside
  }
  return inside
}
let sampled = 0
for (const [kind, rings] of d.FARMLAND_POLYGONS) {
  assert.ok(kind === 100 || kind === 200)
  const xs = rings[0].map(p => p[0] / 2), zs = rings[0].map(p => p[1] / 2)
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const x = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * (i + 0.5) / 8
    const z = Math.min(...zs) + (Math.max(...zs) - Math.min(...zs)) * (j + 0.5) / 8
    if (!insideRing(rings[0], x, z) || rings.slice(1).some(r => insideRing(r, x, z))) continue
    assert.equal(d.getFarmlandInfluence(x, z), 1)
    sampled++
    i = 8
    break
  }
}
assert.ok(sampled > 250)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const forest = d.createForestInfill(points, index, [])
const woodland = d.createWoodlandTrees(points, index, [], () => true)
for (const tree of [...forest, ...woodland]) assert.ok(d.getFarmlandInfluence(tree.x, tree.z) < 1)
const baseline = await load(true)
const original = [
  ...baseline.createForestInfill(points, index, []),
  ...baseline.createWoodlandTrees(points, index, [], () => true),
]
const onFields = original.filter(t => d.getFarmlandInfluence(t.x, t.z) === 1).length
assert.ok(onFields > 0, '農地内の追加樹木候補に変化がありません')
console.log(`農地照合成功: ${d.FARMLAND_POLYGONS.length}区画 / 農地内の追加樹木候補${onFields}本を除外`)
