import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { appendTerrainShoulder, createDrainageGeometry, getDrainageProfile, DRAINAGE_END_TAPER_METERS } from './terrainShoulder'
      export { OBSERVED_DRAINAGE_CHANNEL } from './roadFixtures'
      export { ROAD_RENDER_POINTS, getRouteNormal } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { getTerrainHeight } from './terrainHeight'
      export { createRouteSegmentIndex } from './routeSpatialIndex'
      export { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const channel = data.OBSERVED_DRAINAGE_CHANNEL
const close = (a, b) => Math.abs(a - b) < 1e-8
for (const station of [channel.fromDistanceMeters, channel.toDistanceMeters]) {
  const row = data.getDrainageProfile(station, 10, 9.9)
  for (let index = 1; index < row.length; index++) {
    const slope = (9.9 - 10) / (3 + 0.15)
    assert.ok(close(row[index].height - row[0].height, slope * (row[index].offset - row[0].offset)), '端部が斜面につながっていません')
  }
}
const profile = data.getDrainageProfile(3200, 10, 9.9)
assert.ok(close(profile[3].offset - profile[0].offset, channel.widthMeters))
for (const index of [1, 2]) {
  const originalHeight = 10 + (9.9 - 10) * (profile[index].offset - (data.getRoadSurfaceWidthAtDistance(3200) / 2 - 0.15)) / 3.15
  assert.ok(close(originalHeight - profile[index].height, channel.depthMeters), '側溝底が斜面より低くありません')
}
const points = data.ROAD_RENDER_POINTS.filter((p) => p.distanceMeters >= channel.fromDistanceMeters - 2 && p.distanceMeters <= channel.toDistanceMeters + 2)
const routeIndex = data.createRouteSegmentIndex(data.ROAD_RENDER_POINTS)
const heightAt = (x, z) => data.getTerrainHeight(x, z, data.ROAD_RENDER_POINTS, routeIndex).height
for (const side of [-1, 1]) {
  const vertices = [], terrain = [], drainage = [], uvs = new Map()
  data.appendTerrainShoulder(points, side, heightAt, vertices, terrain, drainage, uvs)
  assert.equal(drainage.length > 0, side === channel.side, '側溝の配置側が違います')
  assert.ok([...terrain, ...drainage].every((i) => Number.isInteger(i) && i >= 0 && i * 3 < vertices.length))
  if (side !== channel.side) continue
  const mesh = data.createDrainageGeometry(vertices, drainage, uvs)
  assert.equal(mesh.getIndex().count, drainage.length)
  assert.equal(mesh.getAttribute('position').count, mesh.getAttribute('uv').count)
  assert.ok(mesh.getAttribute('position').count < 5000, '側溝UVが全線へ増えています')
  assert.ok([...mesh.getAttribute('normal').array].every(Number.isFinite))
  const terrainGeometry = new data.BufferGeometry()
  terrainGeometry.setAttribute('position', new data.Float32BufferAttribute(vertices, 3))
  terrainGeometry.setIndex(terrain)
  const material = new data.MeshBasicMaterial({ side: data.DoubleSide })
  const terrainMesh = new data.Mesh(terrainGeometry, material)
  const drainageMesh = new data.Mesh(mesh, material)
  terrainMesh.updateMatrixWorld(); drainageMesh.updateMatrixWorld()
  for (let index = 0; index < drainage.length; index += 3) {
    const [a, b, c] = drainage.slice(index, index + 3).map((i) => vertices.slice(i * 3, i * 3 + 3))
    const normalY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
    assert.ok(normalY >= -1e-9, '側溝の面が裏向きです')
  }
  for (let station = channel.fromDistanceMeters + 2; station < channel.toDistanceMeters - 2; station += 1) {
    const index = points.findIndex((p) => Math.abs(p.distanceMeters - station) < 1e-7)
    assert.ok(index > 0)
    const p = points[index], normal = data.getRouteNormal(points, index)
    const offset = data.getRoadSurfaceWidthAtDistance(station) / 2 + 0.02 + channel.widthMeters / 2
    const ray = new data.Raycaster(
      new data.Vector3(p.x + normal.x * offset * side, p.y + 10, p.z + normal.z * offset * side),
      new data.Vector3(0, -1, 0),
    )
    const drainHit = ray.intersectObject(drainageMesh)[0]
    const terrainHit = ray.intersectObject(terrainMesh)[0]
    assert.ok(drainHit, `側溝面がありません ${station}m`)
    assert.ok(!terrainHit || drainHit.distance <= terrainHit.distance + 1e-4, `地形が側溝底を覆っています ${station}m`)
  }
  mesh.dispose(); terrainGeometry.dispose(); material.dispose()
}
console.log('側溝検証成功: 断面・端部接続・配置側・面向き・UV・底面の遮蔽')
