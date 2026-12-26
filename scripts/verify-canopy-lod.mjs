import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './forestGeometry'
      export * from './canopyLod'
      export { Matrix4, Color, MeshStandardMaterial, PerspectiveCamera, Vector3, Quaternion } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const data = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
assert.equal(data.CANOPY_LOD_DISTANCE_METERS, 50, '樹冠の近距離LODを50mへ切り替える')
const pairs = [
  [data.createConiferCanopyGeometry(), data.createDistantConiferCanopyGeometry()],
  [data.createBroadleafCanopyGeometry(), data.createDistantBroadleafCanopyGeometry()],
]
const counts = []
for (const [near, far] of pairs) {
  const triangles = (g) => (g.index?.count ?? g.getAttribute('position').count) / 3
  counts.push([triangles(near), triangles(far)])
  assert.ok(triangles(far) < triangles(near) * 0.4)
  for (const geometry of [near, far]) {
    const position = geometry.getAttribute('position')
    for (const name of ['position', 'normal', 'uv']) {
      const attribute = geometry.getAttribute(name)
      assert.equal(attribute.count, position.count)
      assert.ok([...attribute.array].every(Number.isFinite))
    }
    geometry.computeBoundingBox()
  }
  // 遠距離形状は近距離の高さと輪郭から大きく外れない。
  for (const axis of ['x', 'y', 'z']) {
    assert.ok(Math.abs(near.boundingBox.min[axis] - far.boundingBox.min[axis]) < 0.4)
    assert.ok(Math.abs(near.boundingBox.max[axis] - far.boundingBox.max[axis]) < 0.4)
  }
  const entries = [0, 15, 32].map((x, index) => ({
    matrix: new data.Matrix4().compose(new data.Vector3(1000 + x, 20 + index, -3000),
      new data.Quaternion(), new data.Vector3(1 + index / 3, 1 + index / 3, 1 + index / 3)),
    color: new data.Color().setHSL(0.3, 0.4, 0.4 + index * 0.1),
  }))
  const material = new data.MeshStandardMaterial()
  const lod = data.createCanopyLodCell(entries, near, far, material)
  lod.updateMatrixWorld(true)
  for (const { object } of lod.levels) {
    assert.equal(object.count, entries.length)
    assert.ok(object.boundingSphere && object.castShadow && object.receiveShadow)
    entries.forEach(({ matrix, color }, index) => {
      const actual = new data.Matrix4()
      object.getMatrixAt(index, actual)
      actual.premultiply(lod.matrixWorld)
      assert.ok(actual.elements.every((value, i) => Math.abs(value - matrix.elements[i]) < 1e-4))
      const actualColor = new data.Color()
      object.getColorAt(index, actualColor)
      assert.ok(Math.abs(actualColor.r - color.r) < 1e-6 && Math.abs(actualColor.g - color.g) < 1e-6
        && Math.abs(actualColor.b - color.b) < 1e-6)
    })
  }
  const camera = new data.PerspectiveCamera()
  const select = (distance) => {
    camera.position.copy(lod.position).add(new data.Vector3(distance, 0, 0))
    camera.updateMatrixWorld(true)
    lod.update(camera)
    return lod.getCurrentLevel()
  }
  assert.equal(select(40), 0)
  assert.equal(select(100), 1)
  const radius = Math.max(...entries.map(({ matrix }) => new data.Vector3().setFromMatrixPosition(matrix).distanceTo(lod.position)))
  const threshold = data.CANOPY_LOD_DISTANCE_METERS + radius
  assert.equal(lod.levels[1].distance, threshold)
  assert.equal(select(data.CANOPY_LOD_DISTANCE_METERS - 1), 0)
  assert.equal(select(threshold + 1), 1)
  assert.equal(select(threshold - 1), 1)
  assert.equal(select(threshold * (1 - data.CANOPY_LOD_HYSTERESIS) - 1), 0)
  const orchardLod = data.createCanopyLodCell(entries, near, far, material, undefined, undefined, undefined, false, 40)
  assert.equal(orchardLod.levels[0].object.castShadow, false)
  assert.equal(orchardLod.levels[1].object.castShadow, false)
  assert.equal(orchardLod.levels[1].distance, 40 + radius)
  data.disposeCanopyLodCell(orchardLod)
  // 林内の追加樹冠は遠距離形状へ切り替え、表示距離の外では描画しない。
  const woodlandLod = data.createCanopyLodCell(entries, near, far, material,
    undefined, undefined, undefined, false, 65, 160, false)
  woodlandLod.updateMatrixWorld(true)
  assert.equal(woodlandLod.levels.length, 3)
  assert.equal(woodlandLod.levels[0].object.receiveShadow, false)
  assert.equal(woodlandLod.levels[1].object.castShadow, false)
  for (const [distance, level] of [[0, 0], [100, 1], [200, 2], [0, 0]]) {
    camera.position.copy(woodlandLod.position).add(new data.Vector3(distance, 0, 0))
    camera.updateMatrixWorld(true)
    woodlandLod.update(camera)
    assert.equal(woodlandLod.getCurrentLevel(), level)
  }
  assert.throws(() => data.createCanopyLodCell(entries, near, far, material,
    undefined, undefined, undefined, false, 65, 60), RangeError)
  data.disposeCanopyLodCell(woodlandLod)
  const spread = [0, 80, 160].map((x, i) => ({
    matrix: new data.Matrix4().makeTranslation(x, 0, 0),
    color: new data.Color().setRGB(0.3 + i * 0.1, 0.4, 0.5),
  }))
  const individual = data.createCanopyLodCell(spread, near, far, material,
    undefined, undefined, undefined, false, 65, 200, false, true)
  individual.updateMatrixWorld(true)
  const [nearMesh, farMesh] = individual.levels[0].object.children
  const selectIndividual = x => {
    camera.position.set(x, 0, 0)
    camera.updateMatrixWorld(true)
    individual.update(camera)
  }
  selectIndividual(0)
  assert.equal(nearMesh.count, 1)
  assert.equal(farMesh.count, 2)
  const seen = new Set()
  for (const mesh of [nearMesh, farMesh]) for (let i = 0; i < mesh.count; i++) {
    const matrix = new data.Matrix4(), color = new data.Color()
    mesh.getMatrixAt(i, matrix)
    matrix.premultiply(individual.matrixWorld)
    mesh.getColorAt(i, color)
    const match = spread.findIndex(entry => entry.matrix.elements.every((v, j) => Math.abs(v - matrix.elements[j]) < 1e-5)
      && Math.abs(entry.color.r - color.r) < 1e-6)
    assert.ok(match >= 0 && !seen.has(match))
    seen.add(match)
  }
  assert.equal(seen.size, 3)
  selectIndividual(80)
  assert.equal(nearMesh.count, 1)
  selectIndividual(1000)
  assert.equal(individual.getCurrentLevel(), 2)
  selectIndividual(160)
  assert.equal(individual.getCurrentLevel(), 0)
  assert.equal(nearMesh.count, 1)
  data.disposeCanopyLodCell(individual)
  // 近景の枝葉・通常樹冠・遠景を同じ区画内で個別に選ぶ。
  const threeTier = data.createCanopyLodCell(spread, near, far, material, near, material, undefined,
    true, 90, undefined, true, true)
  threeTier.updateMatrixWorld(true)
  const tiers = threeTier.levels[0].object.children
  const selectTiers = x => {
    camera.position.set(x, 2.6, 0)
    camera.updateMatrixWorld(true)
    threeTier.update(camera)
    return tiers.map(mesh => mesh.count)
  }
  assert.deepEqual(selectTiers(0), [1, 1, 1])
  assert.deepEqual(selectTiers(71), [1, 1, 1])
  assert.deepEqual(selectTiers(69), [1, 1, 1], '樹冠の遠景境界でちらつきます')
  assert.deepEqual(selectTiers(85), [1, 2, 0])
  assert.deepEqual(selectTiers(0), [1, 1, 1])
  const seenTiers = new Set()
  for (const mesh of tiers) for (let i = 0; i < mesh.count; i++) {
    const matrix = new data.Matrix4(), color = new data.Color()
    mesh.getMatrixAt(i, matrix); matrix.premultiply(threeTier.matrixWorld); mesh.getColorAt(i, color)
    const match = spread.findIndex(entry => entry.matrix.elements.every((v, j) => Math.abs(v - matrix.elements[j]) < 1e-5)
      && Math.abs(entry.color.r - color.r) < 1e-6)
    assert.ok(match >= 0 && !seenTiers.has(match)); seenTiers.add(match)
  }
  assert.equal(seenTiers.size, spread.length)
  // 微小移動の省略が詳細・遠景の往復切替を変えないことを逐次判定と照合する。
  const detailFlags = [false, false, false], farFlags = [false, false, false]
  const path = [0, 0.1, 0.2, 0.3, 17.9, 18.1, 20.4, 20.5, 79.1, 79.3, 89.9, 90.1,
    160, 90, 79.2, 18, 0, 0, -15, 175, 80, 0]
  for (const x of path) {
    selectTiers(x)
    for (let i = 0; i < spread.length; i++) {
      const distance = Math.abs(x - i * 80)
      const threshold = 18 / (detailFlags[i] ? 1 - 0.12 : 1)
      detailFlags[i] = distance < threshold
      const farThreshold = 90 * (farFlags[i] ? 1 - 0.12 : 1)
      farFlags[i] = !detailFlags[i] && distance >= farThreshold
    }
    const expected = [detailFlags.filter(Boolean).length,
      detailFlags.filter((flag, i) => !flag && !farFlags[i]).length, farFlags.filter(Boolean).length]
    assert.deepEqual(tiers.map(mesh => mesh.count), expected, `逐次判定との差 x=${x}`)
  }
  const distanceSquared = data.Vector3.prototype.distanceToSquared
  let calls = 0
  try {
    data.Vector3.prototype.distanceToSquared = function (other) {
      calls++
      return distanceSquared.call(this, other)
    }
    selectTiers(15)
    const movedCalls = calls
    calls = 0
    selectTiers(15)
    assert.ok(movedCalls - calls >= spread.length, '静止時に株ごとの距離を再計算しています')
  } finally {
    data.Vector3.prototype.distanceToSquared = distanceSquared
  }
  data.disposeCanopyLodCell(threeTier)
  assert.throws(() => data.createCanopyLodCell([], near, far, material), RangeError)
  data.disposeCanopyLodCell(lod)
  near.dispose()
  far.dispose()
  material.dispose()
}
console.log(`樹冠遠距離検証成功: 針葉樹${counts[0].join('→')} / 広葉樹${counts[1].join('→')}三角形`)
