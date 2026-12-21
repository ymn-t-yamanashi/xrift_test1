import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './roadsideThicket'
      export { createThicketSurfaceTexture, BROADLEAF_LEAF_UV } from './broadleafSurface'
      export { groupSpatialInstances } from './spatialInstances'
      export { createCanopyLodCell, disposeCanopyLodCell } from './canopyLod'
      export { Matrix4, Color, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three'
      export { ROAD_RENDER_POINTS, getRoadRenderPointAtDistance } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { OBSERVED_THEATRE_MUSEUM_SIGN } from './roadFixtures'
      export { HISTORIC_PEDESTRIAN_BRIDGE } from './route'
      export { JUNCTION_GAP } from './plateauJunctionData'
      export { isNearJunctionArea } from './plateauJunction'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const geometry = data.createThicketGeometry()
const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal')
assert.equal(position.count, normal.count)
const uv = geometry.getAttribute('uv')
assert.equal(uv.count, position.count)
assert.ok(Array.from({ length: uv.count }, (_, i) => uv.getX(i) !== data.BROADLEAF_LEAF_UV).some(Boolean), '葉群の UV がありません')
assert.ok(Array.from({ length: uv.count }, (_, i) => uv.getX(i) === data.BROADLEAF_LEAF_UV && uv.getY(i) === data.BROADLEAF_LEAF_UV).some(Boolean), '立体葉の UV がありません')
for (const attr of [position, normal, uv, geometry.getAttribute('color')]) {
  assert.ok([...attr.array].every(Number.isFinite))
}
let radius = 0, height = 0
for (let i = 0; i < position.count; i += 1) {
  radius = Math.max(radius, Math.hypot(position.getX(i), position.getZ(i)))
  height = Math.max(height, position.getY(i))
}
assert.ok(radius <= 0.92 && height > 1 && height < 1.6, '低木の外形が配置余裕を超えています')
const triangles = position.count / 3
assert.ok(triangles < 800, '低木形状の三角形数が予算を超えています')
geometry.dispose()
const nearThicket = data.createThicketGeometry(), farThicket = data.createDistantThicketGeometry()
const triangleCount = g => (g.index?.count ?? g.getAttribute('position').count) / 3
assert.ok(triangleCount(farThicket) < triangleCount(nearThicket) * 0.35, '遠景の面数を削減できていません')
for (const g of [nearThicket, farThicket]) {
  g.computeBoundingBox()
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const attr = g.getAttribute(name)
    assert.equal(attr.count, g.getAttribute('position').count)
    assert.ok([...attr.array].every(Number.isFinite))
  }
}
for (const axis of ['x', 'y', 'z']) for (const bound of ['min', 'max']) {
  assert.ok(Math.abs(nearThicket.boundingBox[bound][axis] - farThicket.boundingBox[bound][axis]) < 0.3,
    `低木の近景・遠景の外形差 ${axis} ${bound}`)
}
const lodMaterial = new data.MeshStandardMaterial()
const lodEntries = [0, 55].map(x => ({ matrix: new data.Matrix4().makeTranslation(x, 0, 0), color: new data.Color(0xffffff) }))
const lod = data.createCanopyLodCell(lodEntries, nearThicket, farThicket, lodMaterial,
  undefined, undefined, undefined, true, 35, undefined, true, true)
lod.updateMatrixWorld(true)
const camera = new data.PerspectiveCamera()
const select = x => {
  camera.position.set(x, 0, 0)
  camera.updateMatrixWorld(true)
  lod.update(camera)
  return lod.levels[0].object.children.map(mesh => mesh.count)
}
assert.deepEqual(select(0), [1, 1])
assert.deepEqual(select(36), [1, 1])
assert.deepEqual(select(34), [1, 1], '切替境界で遠景がちらつきます')
assert.deepEqual(select(30), [2, 0], '近づいた株が近景に戻りません')
assert.deepEqual(select(34), [2, 0], '近景へ戻った株が境界でちらつきます')
assert.deepEqual(select(55), [1, 1])
assert.equal(lod.getCurrentLevel(), 0)
assert.ok(lod.levels[0].object.children.every(mesh => mesh.castShadow && mesh.receiveShadow))
data.disposeCanopyLodCell(lod)
nearThicket.dispose(); farThicket.dispose(); lodMaterial.dispose()
for (const [name, shrub] of [
  ['近景', data.createRoadsideShrubGeometry()],
  ['遠景', data.createDistantRoadsideShrubGeometry()],
]) {
  const p = shrub.getAttribute('position'), n = shrub.getAttribute('normal')
  assert.equal(p.count, n.count)
  assert.equal(p.count, shrub.getAttribute('uv').count)
  let radius = 0, top = -Infinity
  for (let i = 0; i < p.count; i++) {
    radius = Math.max(radius, Math.hypot(p.getX(i), p.getZ(i)))
    top = Math.max(top, p.getY(i))
    assert.ok(Number.isFinite(n.getX(i) + n.getY(i) + n.getZ(i)))
  }
  assert.ok(radius <= 0.9 && top > 0.5 && top < 0.9, name + '低木が配置範囲を超えています')
  shrub.dispose()
}
const surface = data.createThicketSurfaceTexture()
const { data: pixels, width, height: textureHeight } = surface.image
assert.ok(pixels.some((value, i) => i % 4 === 3 && value === 0), '葉群に透けがありません')
const center = (Math.floor(textureHeight / 2) * width + Math.floor(width / 2)) * 4
assert.deepEqual([...pixels.slice(center, center + 4)], [255, 255, 255, 255], '立体葉と枝の色が保持されません')
surface.dispose()
const points = data.ROAD_RENDER_POINTS, index = data.createRouteSegmentIndex(points)
const plants = data.createRoadsideThicket(points)
assert.deepEqual(plants, data.createRoadsideThicket(points))
assert.ok(plants.length > 150 && plants.length < 500)
const instances = data.createThicketInstances(plants)
const cells = data.groupSpatialInstances(instances)
assert.ok(cells.length >= data.THICKET_SECTIONS.length && cells.length > 1, '低木の区画が不足しています')
assert.equal(cells.reduce((sum, cell) => sum + cell.entries.length, 0), plants.length)
for (const [index, { matrix, color }] of instances.entries()) {
  const plant = plants[index], elements = matrix.elements
  assert.deepEqual(elements.slice(12, 15), plant.position)
  assert.ok(Math.abs(Math.hypot(elements[4], elements[5], elements[6]) - plant.scale * plant.heightScale) < 1e-9)
  assert.equal(color.getHexString(), plant.tint.slice(1))
}
const sign = data.OBSERVED_THEATRE_MUSEUM_SIGN
const frame = data.getRoadRenderPointAtDistance(sign.distanceMeters, points)
const signX = frame.x - Math.cos(frame.heading) * sign.lateralOffsetMeters * sign.side
const signZ = frame.z + Math.sin(frame.heading) * sign.lateralOffsetMeters * sign.side
for (const section of data.THICKET_SECTIONS) for (const side of [-1, 1]) {
  const count = plants.filter((p) => p.side === side && p.distanceMeters >= section.fromMeters
    && p.distanceMeters <= section.toMeters).length
  // 舞台芸術公園付近の進入部は道路面を優先する。
  const junction = data.JUNCTION_GAP
  if (side !== junction.side || section.fromMeters < junction.from || section.fromMeters > junction.to) {
    assert.ok(count > 15, '区間の植生が不足しています')
  }
}
for (const plant of plants) {
  assert.ok(Math.abs(plant.distanceMeters - data.HISTORIC_PEDESTRIAN_BRIDGE.distanceMeters) > 2.5, '橋の階段に低木が重なっています')
  const [x, y, z] = plant.position
  assert.equal(data.isNearJunctionArea(x, z, 0.2), false, '進入部に低木が重なっています')
  assert.ok([x, y, z, plant.scale, plant.heightScale, plant.yaw].every(Number.isFinite))
  const projected = data.getNearestRouteProjection(x, z, points, index)
  assert.ok(projected.nearestDistance > data.getRoadSurfaceWidthAtDistance(projected.nearestDistanceMeters) / 2 + radius * plant.scale,
    '樹冠が道路へ侵入しています')
  assert.ok(Math.hypot(x - signX, z - signZ) > sign.widthMeters / 2 + radius * plant.scale,
    '案内板に低木が重なっています')
}
console.log(`路肩低木検証成功: ${plants.length}株 / ${cells.length}区画 / 共有形状${triangles}三角形 / 最大半径${radius.toFixed(2)}m / 道路・案内板余裕`)
