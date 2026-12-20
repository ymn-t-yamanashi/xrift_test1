import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { createHistoricBridgeParts, BRIDGE_DECK_TOP, BRIDGE_STAIR_START, BRIDGE_STAIR_COUNT, BRIDGE_STAIR_TREAD, BRIDGE_STAIR_END } from './historicBridge'
      export { HISTORIC_PEDESTRIAN_BRIDGE } from './route'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { createRouteSegmentIndex } from './routeSpatialIndex'
      export { getTerrainHeight } from './terrainHeight'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const { ROAD_RENDER_POINTS: points, HISTORIC_PEDESTRIAN_BRIDGE: bridge } = data
const index = points.findIndex((point, i) => i < points.length - 1 && point.distanceMeters <= bridge.distanceMeters && points[i + 1].distanceMeters >= bridge.distanceMeters)
assert.ok(index >= 0)
const a = points[index]
const b = points[index + 1]
const f = (bridge.distanceMeters - a.distanceMeters) / (b.distanceMeters - a.distanceMeters)
const origin = [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f]
const rotation = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2
const routeIndex = data.createRouteSegmentIndex(points)
const groundAt = (localZ) => data.getTerrainHeight(
  origin[0] + Math.sin(rotation) * localZ,
  origin[2] + Math.cos(rotation) * localZ,
  points,
  routeIndex,
).height - origin[1]
const ground = {
  stairs: [-1, 1].map((side) => groundAt(side * data.BRIDGE_STAIR_END)),
  piers: [-1, 1].map((side) => groundAt(side * 5.2)),
}
const parts = data.createHistoricBridgeParts(ground)
for (const group of Object.values(parts)) {
  assert.ok(group.length > 0)
  for (const part of group) {
    assert.ok([...part.position, ...part.scale, part.pitch ?? 0].every(Number.isFinite))
    assert.ok(part.scale.every((value) => value > 0))
  }
}
assert.equal(parts.deck.length, 1 + data.BRIDGE_STAIR_COUNT * 2)
assert.equal(parts.concrete.length, 6)
assert.ok(parts.steel.filter((part) => part.pitch !== undefined).length === 12)
const stairClearances = []
for (const [sideIndex, side] of [-1, 1].entries()) {
  const base = ground.stairs[sideIndex] + 0.08
  const rise = (data.BRIDGE_DECK_TOP - base) / data.BRIDGE_STAIR_COUNT
  assert.ok(rise > 0.1 && rise < 0.25, `階段の蹴上げが範囲外: ${rise}`)
  for (let i = 0; i < data.BRIDGE_STAIR_COUNT; i += 1) {
    const z = side * (data.BRIDGE_STAIR_START + (i + 0.5) * data.BRIDGE_STAIR_TREAD)
    const top = data.BRIDGE_DECK_TOP - (i + 1) * rise
    stairClearances.push(top - groundAt(z))
  }
}
const minimumClearance = Math.min(...stairClearances)
assert.ok(minimumClearance > 0, `階段が地形に埋まっています: ${minimumClearance}m`)
console.log(`旧歩道橋検証成功: 鋼材${parts.steel.length}・床/踏板${parts.deck.length}・コンクリート${parts.concrete.length} / 階段最小地形余裕${minimumClearance.toFixed(2)}m / 3インスタンス描画`)
