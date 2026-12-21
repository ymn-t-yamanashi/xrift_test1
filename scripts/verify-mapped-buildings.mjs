import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export { partitionIndexedGeometry, RENDER_CELL_SIZE_METERS } from './spatialGeometry'
      export * from './mappedBuildings'
      export * from './buildingRoof'
      export { SHIZUOKA_BUILDING_ROOFS } from './shizuokaBuildingRoofs'
      export * from './buildingSurface'
      export { BUILDING_FACADE_SURFACE_PERIOD_METERS } from './buildingFacadeSurface'
      export { OSM_BUILDING_FOOTPRINTS } from './osmBuildingData'
      export { PLATEAU_BUILDINGS } from './plateauBuildingData'
      export { ROAD_CENTERLINE_POINTS } from './route'
      export { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { getTerrainHeight } from './terrainHeight'
      export { getTerrainPlacementHeight } from './terrainPlacement'
      export { DIGITAL_TOWER_POSITION, DIGITAL_TOWER_SITE_RADIUS } from './digitalTower'
      export { getSummitParkingLayout, isInsideSummitParkingFootprint } from './summitFacilities'
      export { ROAD_RENDER_POINTS } from './roadGeometry'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const sites = d.getMappedBuildingSites(), points = d.ROAD_RENDER_POINTS
const index = d.createRouteSegmentIndex(points), parking = d.getSummitParkingLayout(d.ROAD_RENDER_POINTS)
assert.ok(sites.length >= 60 && sites.length <= d.OSM_BUILDING_FOOTPRINTS.length + d.PLATEAU_BUILDINGS.length)
assert.equal(new Set(sites.map((s) => s.id)).size, sites.length)
const plateau = new Map(d.PLATEAU_BUILDINGS.map(b => [b.id, b]))
assert.equal(plateau.size, d.PLATEAU_BUILDINGS.length)
assert.ok(sites.filter(s => s.source === 'plateau').length >= 40, 'PLATEAUの建物が不足しています')
assert.ok(sites.some(s => s.source === 'osm'), 'OSMの補完建物がありません')
for (const site of sites) {
  assert.ok(site.area >= 20 && site.floors >= 1 && site.floors <= 40)
  assert.ok(Number.isFinite(site.heightMeters) && site.heightMeters >= 1.5 && site.heightMeters <= 150)
  if (site.source === 'plateau') {
    assert.equal(site.heightMeters, plateau.get(site.id).heightMeters)
    assert.equal(site.solidBaseElevationMeters, plateau.get(site.id).solidBaseElevationMeters)
    assert.ok(Number.isFinite(site.solidBaseElevationMeters))
    assert.deepEqual(site.outline, plateau.get(site.id).outline)
  }
  for (const [x, z] of site.outline) {
    assert.ok(Number.isFinite(x) && Number.isFinite(z))
    assert.ok(d.isNearMappedBuilding(x, z, 0.001), '外形の空間索引に欠落があります')
    const p = d.getNearestRouteProjection(x, z, points, index)
    assert.ok(p.nearestDistance >= d.getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2 + 1.9)
    assert.ok(!d.isInsideSummitParkingFootprint(x, z, parking, 0.9))
  }
  assert.ok(!d.isNearMappedBuilding(d.DIGITAL_TOWER_POSITION.x, d.DIGITAL_TOWER_POSITION.z, d.DIGITAL_TOWER_SITE_RADIUS))
}
assert.equal(d.isNearMappedBuilding(-100000, -100000, 5), false)
const { body, glass } = d.createMappedBuildingGeometry(points, index)
const facadeSites = sites.filter(d.usesBuildingFacadeSurface)
assert.ok(facadeSites.length >= 5, '外壁仕上げの対象が不足しています')
for (const site of sites.filter(s => s.usages.some(u => ['411', '412', '413', '414', '415'].includes(u)) || s.source === 'osm')) {
  assert.equal(d.usesBuildingFacadeSurface(site), false, '住宅や出典のない建物に外壁仕上げを適用しています')
}
const groups = body.groups, bodyIndex = body.getIndex(), bodyPosition = body.getAttribute('position'), bodyUv = body.getAttribute('uv')
let upwardRoofFaces = 0
for (let i = 0; i < bodyIndex.count; i += 3) {
  const a = bodyIndex.getX(i), b = bodyIndex.getX(i + 1), c = bodyIndex.getX(i + 2)
  if (Math.abs(bodyPosition.getY(a) - bodyPosition.getY(b)) > 0.001
    || Math.abs(bodyPosition.getY(a) - bodyPosition.getY(c)) > 0.001) continue
  const normalY = (bodyPosition.getZ(b) - bodyPosition.getZ(a)) * (bodyPosition.getX(c) - bodyPosition.getX(a))
    - (bodyPosition.getX(b) - bodyPosition.getX(a)) * (bodyPosition.getZ(c) - bodyPosition.getZ(a))
  if (Math.abs(normalY) > 10) {
    assert.ok(normalY > 0, '広い水平屋根の法線は上向きにそろえてください')
    upwardRoofFaces++
  }
}
assert.ok(upwardRoofFaces > 10, '水平屋根の検証対象が不足しています')
assert.equal(groups.length, 2)
assert.equal(groups[0].start, 0)
assert.equal(groups[0].count, groups[1].start)
assert.equal(groups[1].start + groups[1].count, bodyIndex.count)
assert.equal(groups[1].materialIndex, 1)
assert.equal(groups[1].count % 6, 0)
for (let i = groups[1].start; i < bodyIndex.count; i += 6) {
  const a = bodyIndex.getX(i), b = a + 1, c = a + 2
  const length = Math.hypot(bodyPosition.getX(a) - bodyPosition.getX(b), bodyPosition.getZ(a) - bodyPosition.getZ(b))
  assert.ok(Math.abs((bodyUv.getX(b) - bodyUv.getX(a)) * d.BUILDING_FACADE_SURFACE_PERIOD_METERS - length) < 0.002,
    '外壁の横方向の模様が伸びています')
  assert.ok(Math.abs((bodyUv.getY(c) - bodyUv.getY(b)) * d.BUILDING_FACADE_SURFACE_PERIOD_METERS
    - (bodyPosition.getY(c) - bodyPosition.getY(b))) < 0.002, '外壁の縦方向の模様が伸びています')
}
const groundAt = (x, z) => {
  const ground = d.getTerrainHeight(x, z, points, index)
  return d.getTerrainPlacementHeight(x, z, points, index, ground)
}
let foundationChecks = 0, worstFoundationGap = -Infinity, worstFoundationAt = ''
for (const site of sites) for (let i = 0; i < site.outline.length; i++) {
  const [ax, az] = site.outline[i], [bx, bz] = site.outline[(i + 1) % site.outline.length]
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4))
  const at = t => [ax + (bx - ax) * t, az + (bz - az) * t]
  for (let j = 0; j < steps; j++) {
    const a = groundAt(...at(j / steps)) - d.BUILDING_FOUNDATION_DEPTH_METERS
    const b = groundAt(...at((j + 1) / steps)) - d.BUILDING_FOUNDATION_DEPTH_METERS
    for (let k = 1; k < 8; k++) {
      const t = k / 8, ground = groundAt(...at((j + t) / steps))
      const gap = a * (1 - t) + b * t - ground
      if (gap > worstFoundationGap) { worstFoundationGap = gap; worstFoundationAt = `${site.id} / 辺${i}` }
      foundationChecks++
    }
  }
}
assert.ok(foundationChecks > 1000)
assert.ok(worstFoundationGap < -0.05, `基礎と地形の間に隙間があります ${worstFoundationAt} / ${worstFoundationGap.toFixed(3)}m`)
// 用途が不明な建物や複雑な外形に推定屋根を適用しない。
const rectangle = [[0, 0], [6, 0], [6, 10], [0, 10]]
assert.equal(d.getBuildingRoofLayout(rectangle, ['461'], 6, 2, 1), null)
assert.equal(d.getBuildingRoofLayout(rectangle, [], 6, 2, 1), null)
assert.equal(d.getBuildingRoofLayout([...rectangle, [1, 1]], ['411'], 6, 2, 1), null)
assert.equal(d.getBuildingRoofLayout(rectangle, ['411'], 3, 2, 1), null)
for (const id of [1, 4]) {
  const roof = d.getBuildingRoofLayout(rectangle, ['411'], 6, 2, id)
  assert.equal(roof.kind, id === 4 ? 'hip' : 'gable')
  assert.ok(roof.rise > 0 && roof.rise < 2)
  assert.equal(d.getBuildingRoofLayout([...rectangle].reverse(), ['411'], 6, 2, id).kind, roof.kind)
}
const { Raycaster, Mesh, MeshBasicMaterial, DoubleSide, Vector2, Vector3, ShapeUtils } = await import('../nihondaira-world/node_modules/three/build/three.module.js')
const roofMesh = new Mesh(body, new MeshBasicMaterial({ side: DoubleSide }))
let roofChecks = 0
let observedChecks = 0
let slopedObservedChecks = 0
for (const site of sites) {
  const observed = d.SHIZUOKA_BUILDING_ROOFS[site.id]
  if (observed) {
    assert.ok([observed.offset, observed.slopeX, observed.slopeZ, ...observed.center].every(Number.isFinite))
    assert.equal(site.source, 'plateau')
    if (Math.hypot(observed.slopeX, observed.slopeZ) > 0.08) slopedObservedChecks++
    let highest = -Infinity
    for (let i = 0; i < site.outline.length; i++) {
      const [ax, az] = site.outline[i], [bx, bz] = site.outline[(i + 1) % site.outline.length]
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4))
      for (let j = 0; j <= steps; j++) highest = Math.max(highest, groundAt(ax + (bx - ax) * j / steps, az + (bz - az) * j / steps))
    }
    const top = d.getMappedBuildingBaseHeight(site, highest, points, index) + site.heightMeters
    const triangles = ShapeUtils.triangulateShape(site.outline.map(([x, z]) => new Vector2(x, z)), [])
    for (const tri of triangles) {
      const x = tri.reduce((sum, i) => sum + site.outline[i][0] / 3, 0)
      const z = tri.reduce((sum, i) => sum + site.outline[i][1] / 3, 0)
      const hits = new Raycaster(new Vector3(x, top + 5, z), new Vector3(0, -1, 0)).intersectObject(roofMesh)
      assert.ok(hits.length && Math.abs(hits[0].point.y - d.getObservedBuildingRoofHeight(observed, top, x, z)) < 0.02,
        `点群から照合した屋根平面が描画されていません ${site.id} / ${hits[0]?.point.y} / ${d.getObservedBuildingRoofHeight(observed, top, x, z)}`)
      assert.ok(hits[0].face.normal.y > 0, '点群照合屋根の法線が下を向いています')
    }
    observedChecks++
    continue
  }
  const roof = d.getBuildingRoofLayout(site.outline, site.usages, site.heightMeters, site.floors, site.id)
  if (!roof) continue
  let highest = -Infinity
  for (let i = 0; i < site.outline.length; i++) {
    const [ax, az] = site.outline[i], [bx, bz] = site.outline[(i + 1) % site.outline.length]
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4))
    for (let j = 0; j <= steps; j++) highest = Math.max(highest, groundAt(ax + (bx - ax) * j / steps, az + (bz - az) * j / steps))
  }
  const top = d.getMappedBuildingBaseHeight(site, highest, points, index) + site.heightMeters
  const [r, s] = roof.ridge, [, b, c] = roof.corners
  const hitAt = (x, z) => new Raycaster(new Vector3(x, top + 5, z), new Vector3(0, -1, 0)).intersectObject(roofMesh)[0]?.point.y
  const rx = (r[0] + s[0]) / 2, rz = (r[1] + s[1]) / 2
  assert.ok(Math.abs(hitAt(rx, rz) - top) < 0.02, '屋根の頂部が記録高さと一致しません')
  const ex = (b[0] + c[0]) / 2, ez = (b[1] + c[1]) / 2
  const slopeY = hitAt(rx * 0.5 + ex * 0.5, rz * 0.5 + ez * 0.5)
  assert.ok(slopeY < top - roof.rise * 0.25, '屋根の傾斜が描画されていません')
  roofChecks++
}
assert.ok(roofChecks >= 1, '住宅の推定屋根が不足しています')
assert.equal(observedChecks, Object.keys(d.SHIZUOKA_BUILDING_ROOFS).length, '点群照合済みの屋根が不足しています')
assert.ok(slopedObservedChecks >= 1 && observedChecks > slopedObservedChecks, '点群照合した平屋根と傾斜屋根を確認してください')
roofMesh.material.dispose()
for (const geometry of [body, glass]) {
  for (const name of ['position', 'normal', 'color', 'uv']) {
    const a = geometry.getAttribute(name)
    assert.ok(a.count > 0 && [...a.array].every(Number.isFinite), `${name} が不正です`)
    assert.equal(a.count, geometry.getAttribute('position').count)
  }
  assert.ok(geometry.getIndex().count >= 3)
}
const surface = d.createBuildingSurfaceTexture()
const pixels = surface.image.data
assert.equal(pixels.length, d.BUILDING_SURFACE_SIZE ** 2 * 4)
assert.deepEqual(pixels, d.createBuildingSurfacePixels())
let minPixel = 255, maxPixel = 0
for (let i = 0; i < pixels.length; i += 4) {
  assert.equal(pixels[i], pixels[i + 1]); assert.equal(pixels[i], pixels[i + 2]); assert.equal(pixels[i + 3], 255)
  minPixel = Math.min(minPixel, pixels[i]); maxPixel = Math.max(maxPixel, pixels[i])
}
assert.ok(minPixel >= 230 && maxPixel <= 255 && maxPixel - minPixel >= 12, '外壁の粒状感が範囲外です')
const glassColors = glass.getAttribute('color')
let reflectedPanes = 0
for (let i = 0; i + 3 < glassColors.count; i += 4) {
  if (Math.abs(glassColors.getY(i + 2) - glassColors.getY(i)) > 0.01) reflectedPanes++
}
assert.ok(reflectedPanes > 100, '窓面の色の変化が不足しています')
surface.dispose()
// 壁の下端が地表に埋まり、屋上が地表より上にあることを確かめる。
const pos = body.getAttribute('position')
const cornerHeights = new Map()
for (let i = 0; i < pos.count; i++) {
  const key = `${pos.getX(i).toFixed(2)}:${pos.getZ(i).toFixed(2)}`
  const values = cornerHeights.get(key)
  if (values) values.push(pos.getY(i))
  else cornerHeights.set(key, [pos.getY(i)])
}
let loweredBuildings = 0
for (const site of sites.filter(s => s.source === 'plateau')) {
  let highest = -Infinity
  for (let i = 0; i < site.outline.length; i++) {
    const [ax, az] = site.outline[i], [bx, bz] = site.outline[(i + 1) % site.outline.length]
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4))
    for (let j = 0; j <= steps; j++) {
      const x = ax + (bx - ax) * j / steps, z = az + (bz - az) * j / steps
      const g = d.getTerrainHeight(x, z, points, index)
      highest = Math.max(highest, d.getTerrainPlacementHeight(x, z, points, index, g))
    }
  }
  const [x, z] = site.outline[0], heights = cornerHeights.get(`${x.toFixed(2)}:${z.toFixed(2)}`) ?? []
  const roof = d.getBuildingRoofLayout(site.outline, site.usages, site.heightMeters, site.floors, site.id)
  const base = d.getMappedBuildingBaseHeight(site, highest, points, index)
  if (base < highest - 0.01) loweredBuildings++
  assert.ok(base <= highest + 0.15 + 1e-8 && base >= highest - Math.min(1.5, site.heightMeters / site.floors / 2) - 1e-8,
    `斜面への埋め込みが上限を超えています ${site.id}`)
  assert.ok(base + site.heightMeters > highest, `屋上が地中に埋まっています ${site.id}`)
  const observed = d.SHIZUOKA_BUILDING_ROOFS[site.id]
  const cornerHeight = observed ? d.getObservedBuildingRoofHeight(observed, base + site.heightMeters, x, z)
    : base + site.heightMeters + (roof ? -roof.rise : 0.2)
  assert.ok(heights.some(y => Math.abs(y - cornerHeight) < 0.01),
    `公開LOD1の高さが屋上に反映されていません ${site.id}`)
}
for (const site of sites.filter(s => s.source === 'osm')) {
  assert.equal(d.getMappedBuildingBaseHeight(site, 42, points, index), 42.15)
}
assert.ok(loweredBuildings > 0, '公開底面標高による斜面配置の調整がありません')
let buried = 0, above = 0
for (let i = 0; i < pos.count; i += 37) {
  const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
  const g = d.getTerrainHeight(x, z, points, index)
  const ground = d.getTerrainPlacementHeight(x, z, points, index, g)
  if (y < ground - 0.1) buried += 1
  if (y > ground + 2) above += 1
}
assert.ok(buried > 10 && above > 10, '建物の接地を確認できません')
console.log(`建物検証成功: PLATEAU ${sites.filter(s => s.source === 'plateau').length}件・OSM補完 ${sites.filter(s => s.source === 'osm').length}件 / 壁屋上${body.getIndex().count / 3}三角形 / 接地・道路・施設余裕`)
// 描画区画は元の三角形・材質・頂点属性を保ち、衝突用の元形状には触れない。
for (const source of [body, glass]) {
  const parts = d.partitionIndexedGeometry(source, d.RENDER_CELL_SIZE_METERS)
  assert.ok(parts.length > 1)
  const original = source.getIndex()
  const expected = new Map()
  const groups = source.groups.length ? source.groups : [{ start: 0, count: original.count, materialIndex: 0 }]
  for (const group of groups) for (let i = group.start; i < group.start + group.count; i += 3) {
    const key = [group.materialIndex, original.getX(i), original.getX(i + 1), original.getX(i + 2)].join(':')
    expected.set(key, (expected.get(key) ?? 0) + 1)
  }
  for (const { geometry } of parts) {
    for (const name of Object.keys(source.attributes)) assert.equal(geometry.getAttribute(name), source.getAttribute(name))
    const index = geometry.getIndex(), positions = geometry.getAttribute('position')
    const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: index.count, materialIndex: 0 }]
    for (const group of groups) for (let i = group.start; i < group.start + group.count; i += 3) {
      const vertices = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
      const key = [group.materialIndex, ...vertices].join(':')
      const count = expected.get(key) ?? 0
      assert.ok(count > 0, '区画に余分な面があります')
      if (count === 1) expected.delete(key); else expected.set(key, count - 1)
      for (const v of vertices) assert.ok(geometry.boundingBox.containsPoint({
        x: positions.getX(v), y: positions.getY(v), z: positions.getZ(v),
      }))
    }
    geometry.dispose()
  }
  assert.equal(expected.size, 0, '区画から面が欠けています')
}
body.dispose(); glass.dispose()
