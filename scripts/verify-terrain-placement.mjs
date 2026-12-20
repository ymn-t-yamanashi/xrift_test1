import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { referenceClippedTerrainHeight } from './terrain-grid-reference.mjs'

const bundle = await build({
  stdin: {
    contents: `
      export * from './terrainPlacement'
      export * from './terrainHeight'
      export * from './terrainShoulder'
      export * from './terrainShoulderSurface'
      export * from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance, WORLD_CONFIG } from './constants'
      export { TUNNEL } from './route'
      export { getTerrainRoadCutDistance } from './terrainCut'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const grid = d.getTerrainPlacementGrid(points)
const vertices = [], terrain = [], drainage = [], uvs = new Map()
const outerHeight = (x, z) => d.getTerrainHeight(x, z, points, index).height
for (const side of [-1, 1]) d.appendTerrainShoulder(points, side, outerHeight, vertices, terrain, drainage, uvs)

// 描画に使う路肩・側溝の三角形を位置で索引化する。
const bins = new Map(), binSize = 5
const binKey = (x, z) => `${x},${z}`
const triangles = terrain.concat(drainage)
for (let i = 0; i < triangles.length; i += 3) {
  const ids = triangles.slice(i, i + 3).map(n => n * 3)
  const xs = ids.map(n => vertices[n]), zs = ids.map(n => vertices[n + 2])
  for (let bz = Math.floor(Math.min(...zs) / binSize); bz <= Math.floor(Math.max(...zs) / binSize); bz++) {
    for (let bx = Math.floor(Math.min(...xs) / binSize); bx <= Math.floor(Math.max(...xs) / binSize); bx++) {
      const key = binKey(bx, bz)
      if (!bins.has(key)) bins.set(key, [])
      bins.get(key).push(ids)
    }
  }
}
const shoulderHeight = (x, z) => {
  let height = null
  const cross = (a, b, px, pz) =>
    (vertices[b] - vertices[a]) * (pz - vertices[a + 2])
    - (vertices[b + 2] - vertices[a + 2]) * (px - vertices[a])
  for (const [a, b, c] of bins.get(binKey(Math.floor(x / binSize), Math.floor(z / binSize))) ?? []) {
    const area = cross(a, b, vertices[c], vertices[c + 2])
    if (Math.abs(area) < 1e-12) continue
    const weights = [cross(b, c, x, z) / area, cross(c, a, x, z) / area, cross(a, b, x, z) / area]
    if (Math.min(...weights) < -1e-8) continue
    const y = weights[0] * vertices[a + 1] + weights[1] * vertices[b + 1] + weights[2] * vertices[c + 1]
    height = height === null ? y : Math.max(height, y)
  }
  return height
}

let checked = 0, missing = 0, worst = 0, worstAt = '', overlapRise = 0, overlapAt = ''
for (let station = 5; station < points.at(-1).distanceMeters - 5; station += 5) {
  const frame = d.getRoadRenderPointAtDistance(station, points)
  const half = d.getRoadSurfaceWidthAtDistance(station) / 2
  for (const side of [-1, 1]) for (const offset of [-0.1, 0.03, 0.1, 0.65, 1.5, 2.5, 2.75, 2.9, 2.99, 3.01, 3.05, 3.2, 4, 7, 10]) {
    const lateral = (half + offset) * side
    const x = frame.x - Math.cos(frame.heading) * lateral, z = frame.z + Math.sin(frame.heading) * lateral
    const ground = d.getTerrainHeight(x, z, points, index)
    const nearestHalf = d.getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2
    // 別の道路面に入る折返し部分は接地対象から除く。
    if (ground.distanceToRoad < nearestHalf - 0.15) continue
    const shoulder = shoulderHeight(x, z)
    const terrainHeight = referenceClippedTerrainHeight(d, grid, points, index, x, z)
    const surfaces = [shoulder, terrainHeight].filter(y => y !== null)
    if (!surfaces.length) {
      // 隧道内空は通常の草地路肩を省き、専用の覆工・路肩・土被りで構成する。
      const inTunnel = ground.distanceMeters > d.TUNNEL.fromMeters && ground.distanceMeters < d.TUNNEL.toMeters
        && ground.distanceToRoad < d.getTerrainRoadCutDistance(ground.distanceMeters) + 1
      if (!inTunnel) missing++
      continue
    }
    if (shoulder !== null && terrainHeight !== null && ground.distanceToRoad < half + 3) {
      if (terrainHeight - shoulder > overlapRise) {
        overlapRise = terrainHeight - shoulder
        overlapAt = `${station}m / ${side} / ${offset}m / (${x.toFixed(2)}, ${z.toFixed(2)})`
      }
    }
    const expected = Math.max(...surfaces)
    const actual = d.getTerrainPlacementHeight(x, z, points, index, ground)
    const error = Math.abs(actual - expected)
    if (error > worst) {
      worst = error
      worstAt = `${station}m / ${side} / ${offset}m / 配置${actual.toFixed(3)} 描画${expected.toFixed(3)} 路肩${shoulder?.toFixed(3)} 地形${terrainHeight?.toFixed(3)} 道路距離${ground.distanceToRoad.toFixed(3)}`
    }
    checked++
  }
}
assert.ok(checked > 40000, `照合点が不足しています: ${checked}`)
assert.equal(missing, 0, `路肩と地形の接続に隙間があります: ${missing}点`)
assert.ok(overlapRise < 0.15, `重なり部分の地形段差が大きすぎます: ${overlapRise.toFixed(3)}m / ${overlapAt}`)
assert.ok(worst < 0.05, `描画面との最大差 ${worst.toFixed(3)}m (${worstAt})`)
console.log(`路肩・地形の描画面照合成功: ${checked}点 / 最大差${worst.toFixed(3)}m / 重なり部分の地形上昇${overlapRise.toFixed(3)}m`)
