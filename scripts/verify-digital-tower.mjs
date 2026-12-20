import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './digitalTower'
      export * from './summitFacilities'
      export * from './routeSpatialIndex'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { getTerrainHeight } from './terrainHeight'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = data.ROAD_RENDER_POINTS, index = data.createRouteSegmentIndex(points)
const { x, z } = data.DIGITAL_TOWER_POSITION
const ground = (px, pz) => data.getTerrainHeight(px, pz, points, index).height
const base = data.getDigitalTowerBaseHeight(ground)
const parking = data.getSummitParkingLayout(points)
const projection = data.getNearestRouteProjection(x, z, points, index)
assert.ok(projection.nearestDistance > data.DIGITAL_TOWER_SITE_RADIUS + 5, '道路と基礎が重なっています')
assert.equal(data.isInsideSummitParkingFootprint(x, z, parking, data.DIGITAL_TOWER_SITE_RADIUS), false, '駐車場と基礎が重なっています')
assert.equal(data.isInsideDigitalTowerSite(x, z), true)
assert.equal(data.isInsideDigitalTowerSite(x + data.DIGITAL_TOWER_SITE_RADIUS + 1, z), false)
assert.equal(data.shouldKeepForestTree(x, z, 1, points, index, parking), false)

const pad = data.createDigitalTowerGround(base, ground)
const p = pad.getAttribute('position'), n = pad.getAttribute('normal')
assert.ok([...p.array, ...n.array].every(Number.isFinite))
for (let i = 0; i < p.count; i += 1) {
  const radius = Math.hypot(p.getX(i), p.getZ(i))
  if (Math.abs(radius - data.DIGITAL_TOWER_PAD_RADIUS) < 0.01) {
    assert.equal(p.getY(i), 0)
    assert.ok(base > ground(x + p.getX(i), z + p.getZ(i)))
  }
  if (Math.abs(radius - data.DIGITAL_TOWER_SITE_RADIUS) < 0.01) {
    assert.ok(Math.abs(base + p.getY(i) - ground(x + p.getX(i), z + p.getZ(i)) - 0.035) < 0.001)
  }
  assert.ok(n.getY(i) > 0, '基礎の面が下を向いています')
}
const tower = data.createDigitalTowerGeometry()
tower.computeBoundingBox()
const box = tower.boundingBox
assert.ok(Math.abs(box.min.y) < 1e-5 && Math.abs(box.max.y - data.DIGITAL_TOWER_HEIGHT) < 1e-5)
for (const name of ['position', 'normal', 'color']) {
  assert.ok(tower.getAttribute(name).array.every(Number.isFinite), `${name}に非有限値があります`)
}
assert.ok(box.max.x - box.min.x >= 25 && box.max.z - box.min.z >= 25)
console.log(`山頂塔検証成功: 高さ${data.DIGITAL_TOWER_HEIGHT}m / 道路から${projection.nearestDistance.toFixed(1)}m / 基礎半径${data.DIGITAL_TOWER_SITE_RADIUS}m / ${tower.getAttribute('position').count / 3}三角形`)
pad.dispose()
tower.dispose()
