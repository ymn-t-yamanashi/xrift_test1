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
const geometries = d.createTerrainGeometry(d.ROAD_RENDER_POINTS, true, true)
const terrain = geometries.terrain
const mobileTerrain = geometries.collisionSurface
assert.ok(mobileTerrain, 'モバイル簡略地形がありません')
const parking = d.createSummitParkingSurface(d.ROAD_RENDER_POINTS)
const verifySplit = source => {
  const { outside: [outsideVertices, outside], patch: [patchVertices, patch] } = d.splitSummitTerrainCollision(source, parking)
  const positions = source.getAttribute('position'), indices = source.getIndex()
  assert.ok(outside.length > 0 && patch.length > 0 && patch.length < indices.count / 20)
  assert.equal(outside.length + patch.length, indices.count, '地形の三角形数が変わりました')
  assert.ok(outsideVertices.length <= positions.array.length, '未使用の地形頂点が衝突データに残っています')
  let outsideCursor = 0, patchCursor = 0
  const sameVertex = (array, index, original) => {
    for (let axis = 0; axis < 3; axis++) assert.equal(array[index * 3 + axis], positions.array[original * 3 + axis])
  }
  const p = parking.surface.getAttribute('position'), { centerX, centerZ, heading } = parking.layout
  const cos = Math.cos(heading), sin = Math.sin(heading)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (let i = 0; i < p.count; i++) {
    const x = centerX + p.getX(i) * cos + p.getZ(i) * sin
    const z = centerZ - p.getX(i) * sin + p.getZ(i) * cos
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z)
  }
  minX -= 12; maxX += 12; minZ -= 12; maxZ += 12
  for (let i = 0; i < indices.count; i += 3) {
    const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2)
    const xs = [positions.getX(a), positions.getX(b), positions.getX(c)]
    const zs = [positions.getZ(a), positions.getZ(b), positions.getZ(c)]
    const isPatch = Math.max(...xs) >= minX && Math.min(...xs) <= maxX
      && Math.max(...zs) >= minZ && Math.min(...zs) <= maxZ
    if (!isPatch) {
      for (let j = 0; j < 3; j++) sameVertex(outsideVertices, outside[outsideCursor + j], [a, b, c][j])
      outsideCursor += 3
    } else {
      for (let j = 0; j < 3; j++) sameVertex(patchVertices, patch[patchCursor + j], [a, b, c][j])
      patchCursor += 3
    }
  }
  assert.equal(outsideCursor, outside.length)
  assert.equal(patchCursor, patch.length)
  return { outsideVertices, outside, patchVertices, patch, indices }
}
const full = verifySplit(terrain)
const mobile = verifySplit(mobileTerrain)
const byteLength = ({ outsideVertices, outside, patchVertices, patch }) =>
  outsideVertices.byteLength + outside.byteLength + patchVertices.byteLength + patch.byteLength
const fullBytes = byteLength(full), mobileBytes = byteLength(mobile)
const formerFullBytes = terrain.getAttribute('position').array.byteLength
  + full.outside.byteLength + full.patchVertices.byteLength + full.patch.byteLength
assert.ok(fullBytes < formerFullBytes, '未使用頂点の除去でメモリが減っていません')
assert.ok(mobileBytes < fullBytes, 'モバイル衝突地形がフル地形より小さくありません')
assert.ok(mobile.indices.count < full.indices.count, 'モバイルの三角形数が削減されていません')
const road = new d.BufferGeometry()
road.setAttribute('position', new d.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3))
road.setIndex([0, 2, 1])
const [combinedVertices, combinedIndices] = d.createRoadParkingCollision(road, parking, [full.patchVertices, full.patch])
const start = combinedVertices.length - full.patchVertices.length
assert.deepEqual(combinedVertices.slice(start), full.patchVertices)
for (let i = 0; i < full.patch.length; i++) {
  assert.equal(combinedIndices[combinedIndices.length - full.patch.length + i], start / 3 + full.patch[i])
}
console.log(`山頂地形衝突検証成功: フル${full.indices.count / 3}面→モバイル${mobile.indices.count / 3}面、配列${formerFullBytes}→${fullBytes} / ${mobileBytes} bytes`)
terrain.dispose(); parking.surface.dispose(); parking.markings.dispose(); road.dispose()
mobileTerrain.dispose(); geometries.drainage.dispose(); geometries.canopySurface?.dispose()
