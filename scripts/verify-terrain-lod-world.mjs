import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: { contents: `
  export { createTerrainGeometry } from './terrainGeometry'
  export { TERRAIN_LOD_DISTANCE_METERS } from './terrainSimplification'
  export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
  export { partitionIndexedGeometry, TERRAIN_RENDER_CELL_SIZE_METERS } from './spatialGeometry'
  export { Mesh, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } from 'three'
`, resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname }, bundle: true, format: 'esm', platform: 'node', write: false })
const m = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
assert.equal(m.TERRAIN_LOD_DISTANCE_METERS, 50, 'カメラから50m以遠で簡略地形へ切り替える')
const terrain = m.createTerrainGeometry(m.ROAD_RENDER_POINTS, true)
assert.ok(terrain.distant)
const full = m.partitionIndexedGeometry(terrain.terrain, m.TERRAIN_RENDER_CELL_SIZE_METERS)
const distant = m.partitionIndexedGeometry(terrain.distant, m.TERRAIN_RENDER_CELL_SIZE_METERS)
const total = cells => cells.reduce((sum, cell) => sum + cell.geometry.getIndex().count / 3, 0)
assert.ok(total(distant) < total(full), '遠方地形の三角形が減っていません')
const material = new m.MeshBasicMaterial({ side: m.DoubleSide })
const ray = new m.Raycaster(new m.Vector3(), new m.Vector3(0, -1, 0), 0, 2000)
const height = (cells, x, z) => {
  const candidates = cells.filter(({ geometry: { boundingBox: b } }) => x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z)
  ray.ray.origin.set(x, 1000, z)
  const hits = candidates.flatMap(({ geometry }) => ray.intersectObject(new m.Mesh(geometry, material)))
  return hits.length ? Math.max(...hits.map(hit => hit.point.y)) : null
}
let checked = 0, maxError = 0
for (const distance of [100, 700, 1200, 2288, 3200, 3400, 4560, 5719, 6200, 6641]) {
  const p = m.getRoadRenderPointAtDistance(distance)
  for (const offset of [-100, -85, -65, -50, 50, 65, 85, 100]) {
    const x = p.x - Math.cos(p.heading) * offset, z = p.z + Math.sin(p.heading) * offset
    const a = height(full, x, z), b = height(distant, x, z)
    assert.equal(a === null, b === null, `地形に穴があります ${distance} / ${offset}`)
    if (a === null) continue
    const error = Math.abs(a - b)
    maxError = Math.max(maxError, error); checked++
    assert.ok(error <= 0.81, `遠方地形の高さ差が大きすぎます ${distance} / ${offset} / ${error}`)
  }
}
assert.ok(checked >= 30)
console.log(`実地形LOD検証成功 三角形 ${total(full)} → ${total(distant)} / ${checked}点 / 最大高さ差 ${maxError.toFixed(3)}m`)
for (const { geometry } of [...full, ...distant]) geometry.dispose()
terrain.terrain.dispose(); terrain.distant.dispose(); terrain.drainage.dispose(); material.dispose()
