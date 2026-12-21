import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export { ROAD_RENDER_POINTS } from './roadGeometry'
    export { createTerrainGeometry } from './terrainGeometry'
    export { createSummitParkingSurface } from './summitParkingSurface'
    export { createRoadParkingCollision, splitSummitTerrainCollision } from './roadParkingCollision'
    export { BufferGeometry, Float32BufferAttribute } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const terrain = d.createTerrainGeometry(d.ROAD_RENDER_POINTS).terrain
const parking = d.createSummitParkingSurface(d.ROAD_RENDER_POINTS)
const { outside: [outsideVertices, outside], patch: [patchVertices, patch] } = d.splitSummitTerrainCollision(terrain, parking)
const positions = terrain.getAttribute('position'), indices = terrain.getIndex()
assert.ok(outside.length > 0 && patch.length > 0 && patch.length < indices.count / 20)
assert.equal(outside.length + patch.length, indices.count, '地形の三角形数が変わりました')
let outsideCursor = 0, patchCursor = 0
const sameVertex = (array, index, original) => {
  for (let axis = 0; axis < 3; axis++) assert.equal(array[index * 3 + axis], positions.array[original * 3 + axis])
}
for (let i = 0; i < indices.count; i += 3) {
  const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2)
  if (outside[outsideCursor] === a && outside[outsideCursor + 1] === b && outside[outsideCursor + 2] === c) {
    for (const vertex of [a, b, c]) sameVertex(outsideVertices, vertex, vertex)
    outsideCursor += 3
  } else {
    for (const vertex of [a, b, c]) sameVertex(patchVertices, patch[patchCursor++], vertex)
  }
}
assert.equal(outsideCursor, outside.length)
assert.equal(patchCursor, patch.length)
const road = new d.BufferGeometry()
road.setAttribute('position', new d.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3))
road.setIndex([0, 2, 1])
const [combinedVertices, combinedIndices] = d.createRoadParkingCollision(road, parking, [patchVertices, patch])
const start = combinedVertices.length - patchVertices.length
assert.deepEqual(combinedVertices.slice(start), patchVertices)
for (let i = 0; i < patch.length; i++) {
  assert.equal(combinedIndices[combinedIndices.length - patch.length + i], start / 3 + patch[i])
}
console.log(`山頂地形衝突検証成功: 全${indices.count / 3}面を維持 / 道路と統合${patch.length / 3}面`)
terrain.dispose(); parking.surface.dispose(); parking.markings.dispose(); road.dispose()
