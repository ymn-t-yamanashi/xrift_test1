import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './junctionPaint'
      export { getRoadCrossfallHeight } from './roadCrossfall'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
      export { getRoadWidthAtDistance } from './constants'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = data.ROAD_RENDER_POINTS
const index = data.createRouteSegmentIndex(points)
for (const outline of data.THEATRON_JUNCTION_OUTLINES) {
  assert.deepEqual(outline[0], outline[outline.length - 1], '導流線が閉じていません')
  for (const [distance, offset] of outline) {
    assert.ok(distance >= 1180 && distance <= 1220)
    assert.ok(Math.abs(offset) + data.JUNCTION_OUTLINE_WIDTH_METERS / 2 < data.getRoadWidthAtDistance(distance) / 2)
  }
}
const geometry = data.createTheatronJunctionOutlineGeometry(points)
const positions = geometry.getAttribute('position')
assert.ok(positions.count > 100 && geometry.getIndex().count > 0)
let minOffset = Infinity, maxOffset = -Infinity
for (let vertex = 0; vertex < positions.count; vertex += 1) {
  const x = positions.getX(vertex), y = positions.getY(vertex), z = positions.getZ(vertex)
  assert.ok([x, y, z].every(Number.isFinite))
  const projection = data.getNearestRouteProjection(x, z, points, index)
  assert.ok(projection.nearestDistanceMeters >= 1185 && projection.nearestDistanceMeters <= 1215)
  assert.ok(Math.abs(projection.signedLateralDistance) < data.getRoadWidthAtDistance(projection.nearestDistanceMeters) / 2)
  assert.ok(Math.abs(y - projection.nearestHeight - data.getRoadCrossfallHeight(projection.signedLateralDistance, projection.nearestDistanceMeters) - data.JUNCTION_OUTLINE_HEIGHT_METERS) < 0.005, '路面勾配から離れています')
  minOffset = Math.min(minOffset, projection.signedLateralDistance)
  maxOffset = Math.max(maxOffset, projection.signedLateralDistance)
}
assert.ok(minOffset < -2.6 && maxOffset > 2.6)
geometry.dispose()
console.log(`てあとろん付近の導流線検証成功: ${data.THEATRON_JUNCTION_OUTLINES.length}組 / ${positions.count}頂点`)
