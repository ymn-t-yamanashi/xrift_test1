import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './tunnelLining'; export * from './tunnelTerrain'; export * from './tunnelSurface';
    export { TUNNEL } from './route'; export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance,
      getRoadCorridorNormalAtDistance } from './roadGeometry'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const straight = s => ({ point: { x: s, y: 0, z: 0 }, normal: { x: 0, z: 1 } })
const { fromMeters: start, toMeters: end } = d.TUNNEL
for (const frame of [straight, s => ({
  point: d.getRoadRenderPointAtDistance(s),
  normal: d.getRoadCorridorNormalAtDistance(d.ROAD_RENDER_POINTS, s),
})]) {
  const geometry = d.createTunnelLiningGeometry(frame, start, end)
  const p = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), normal = geometry.getAttribute('normal')
  assert.ok(p.array.every(Number.isFinite) && uv.array.every(Number.isFinite) && normal.array.every(Number.isFinite))
  const width = 27
  assert.equal(p.count % width, 0)
  assert.equal(geometry.index.count, (p.count / width - 1) * (width - 1) * 6)
  const rows = Array.from({ length: p.count / width }, (_, i) => (uv.getX(i * width) * d.TUNNEL_LINING_LENGTH_METERS + start))
  assert.ok(Math.abs(rows[0] - start) < 1e-5 && Math.abs(rows.at(-1) - end) < 1e-5)
  assert.ok(rows.every((s, i) => !i || s > rows[i - 1]))
  for (let s = start + d.TUNNEL_LINING_LENGTH_METERS; s < end - d.TUNNEL_JOINT_HALF_WIDTH; s += d.TUNNEL_LINING_LENGTH_METERS) {
    for (const [offset, depth] of [[-0.06, 0], [-0.025, d.TUNNEL_JOINT_DEPTH],
      [0.025, d.TUNNEL_JOINT_DEPTH], [0.06, 0]]) {
      const row = rows.findIndex(v => Math.abs(v - s - offset) < 1e-5)
      assert.ok(row >= 0, '打継ぎ断面がありません')
      const f = frame(s + offset), wall = row * width, crown = wall + 13
      assert.ok(Math.abs(p.getY(crown) - f.point.y - d.TUNNEL_ARCH_SPRING_HEIGHT - d.TUNNEL_ARCH_RISE - depth) < 0.00005)
      const lateral = (p.getX(wall) - f.point.x) * f.normal.x + (p.getZ(wall) - f.point.z) * f.normal.z
      assert.ok(Math.abs(lateral + d.TUNNEL_INNER_HALF_WIDTH + depth) < 0.0004, `側壁の溝位置誤差 ${lateral}`)
    }
  }
  geometry.dispose()
}
console.log('隧道覆工検証成功: 直線・実線形の打継ぎ溝と内空・UV')
