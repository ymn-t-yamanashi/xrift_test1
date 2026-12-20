import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
    contents: `
      export * from './tunnelTerrain'
      export * from './tunnelCover'
      export * from './tunnelSurface'
      export { TUNNEL } from './route'
      export { getRoadRenderPointAtDistance as point, ROAD_RENDER_POINTS as points } from './roadGeometry'
      export { getTerrainHeight } from './terrainHeight'
      export { createRouteSegmentIndex as index } from './routeSpatialIndex'
      export { getTerrainShoulderSurfaceHeight as shoulder } from './terrainShoulderSurface'
      export { getShizuokaRoadsideGroundHeight as ground } from './shizuokaTerrain'
    `,
  }, bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const { fromMeters: start, toMeters: end } = d.TUNNEL
const frame = station => {
  const p = d.point(station), a = d.point(station - 0.1), b = d.point(station + 0.1)
  const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz)
  return { point: p, normal: { x: -dz / length, z: dx / length } }
}
const index = d.index(d.points)
for (let s = start + 1; s < end - 1; s += 5) {
  const { point: p, normal: n } = frame(s)
  for (const lateral of [-4.7, 0, 4.7]) {
    const x = p.x + n.x * lateral, z = p.z + n.z * lateral
    const terrain = d.getTerrainHeight(x, z, d.points, index)
    assert.ok(Math.abs(terrain.height - p.y) < 0.2, '隧道内空の地表が上昇しています')
    assert.equal(d.shoulder(x, z, d.points, index), null, `隧道内に通常の草地路肩があります ${s} ${lateral}`)
  }
  const x = p.x + n.x * 7, z = p.z + n.z * 7
  if (s > start + 12 && s < end - 12)
    assert.ok(d.getTerrainHeight(x, z, d.points, index).height > p.y + 3, '隧道側方の土被りが不足しています')
}
const roof = d.createTunnelCoverData(frame, (x, z) => d.getTerrainHeight(x, z, d.points, index).height, d.ground)
const walkway = d.createTunnelWalkwayData(frame)
for (const mesh of [roof.roof, roof.portals, walkway]) {
  assert.equal(mesh.positions.length / 3, mesh.uvs.length / 2)
  assert.ok(mesh.positions.every(Number.isFinite) && mesh.uvs.every(Number.isFinite))
  assert.ok(mesh.indices.length > 0 && mesh.indices.length % 3 === 0)
  assert.ok(mesh.indices.every(i => i >= 0 && i < mesh.positions.length / 3))
}
for (let i = 0; i < roof.roof.positions.length / 3; i++) {
  const rowWidth = 15, column = i % rowWidth
  if (column === 0 || column === rowWidth - 1) continue
  const station = start + (end - start) * Math.floor(i / rowWidth) / (roof.roof.positions.length / 3 / rowWidth - 1)
  assert.ok(roof.roof.positions[i * 3 + 1] >= d.point(station).y + 4.7, '覆工上部に土被りがありません')
}
const lights = d.getTunnelLightStations(start, end)
assert.equal(lights.length, 8)
assert.ok(lights.every((p, i) => p.distance > start && p.distance < end
  && Math.abs(p.lateral) < d.TUNNEL_INNER_HALF_WIDTH && (!i || p.distance > lights[i - 1].distance)))
assert.ok(d.getTunnelLiningTone(0, 0.4) < d.getTunnelLiningTone(0.5, 0.4), '打継ぎがありません')
assert.ok(Math.abs(d.getTunnelLiningTone(0.2, 0.4) - d.getTunnelLiningTone(1.2, 1.4)) < 1e-8)
console.log('隧道検証成功: 75m内空・土被り・坑口・路肩・照明8基・覆工素材')
