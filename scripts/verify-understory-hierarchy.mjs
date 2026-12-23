import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
const bundle = await build({ stdin: {
  contents: `export * from './forestUnderstory'; export * from './spatialInstances'; export * from './spatialLodHierarchy'; export * from './canopyLod';
    export { Group, PerspectiveCamera, Matrix4, BoxGeometry, MeshBasicMaterial, Vector3, Color } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const near = new d.BoxGeometry(), far = new d.BoxGeometry(2, 2, 2), material = new d.MeshBasicMaterial()
const entries = []
for (let x = -260; x <= 260; x += 7) for (let z = -150; z <= 150; z += 11)
  entries.push({
    matrix: new d.Matrix4().makeRotationY(x * 0.01).scale(new d.Vector3(0.8, 1.2, 1.1))
      .setPosition(x, Math.sin(x / 40) * 3, z),
    color: new d.Color().setHSL((x + 300) / 700, 0.4, 0.6),
  })
const flat = new d.Group()
for (const cell of d.groupSpatialInstances(entries, 16))
  flat.add(d.createUnderstoryLodCell(cell.entries, near, far, material, 12, 45))
const grouped = d.createUnderstoryLodHierarchy(entries, near, far, material, 16, 12, 45)
const root = new d.Group(), reference = new d.Group(), candidate = new d.Group()
root.add(reference, candidate); reference.add(flat); candidate.add(grouped)
const camera = new d.PerspectiveCamera(), matrix = new d.Matrix4(), world = new d.Matrix4(), position = new d.Vector3()
const collect = node => {
  const instances = []
  const visit = object => {
    if (!object.visible) return
    if (object.isLOD && object.autoUpdate) object.update(camera)
    if (object.isInstancedMesh && object.visible) {
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, matrix)
        world.multiplyMatrices(object.matrixWorld, matrix)
        position.setFromMatrixPosition(world)
        const color = new d.Color()
        if (object.instanceColor) object.getColorAt(i, color)
        instances.push({ key: object.geometry.uuid + ':' + position.toArray().map(x => x.toFixed(2)).join(','),
          matrix: world.elements.slice(), color: color.toArray() })
      }
    }
    for (const child of object.children) visit(child)
  }
  visit(node)
  return instances.sort((a, b) => a.key.localeCompare(b.key))
}
for (const scale of [1, 0.5, 3, 'せん断']) {
  root.scale.set(scale === 'せん断' ? 3 : 1, 1, scale === 'せん断' ? 0.4 : 1)
  for (const branch of [reference, candidate]) {
    branch.scale.setScalar(scale === 'せん断' ? 1 : scale); branch.position.set(13, 2, -7); branch.rotation.y = 0.4
  }
  for (const [x, z, zoom] of [[900, 900, 1], [0, 0, 1], [20, 5, 1], [80, 0, 1], [0, 0, 1],
    [-250, -100, 0.5], [100, 100, 2], [900, 900, 1], [20, 5, 1], [0, 0, 2]]) {
    camera.position.set(x, 4, z); camera.zoom = zoom; camera.updateMatrixWorld(true)
    root.updateMatrixWorld(true)
    const actual = collect(candidate), expected = collect(reference)
    assert.equal(actual.length, expected.length, `縮尺${scale} 視点${x},${z} ズーム${zoom}`)
    for (let i = 0; i < actual.length; i++) {
      assert.equal(actual[i].key, expected[i].key)
      for (let j = 0; j < 16; j++) assert.ok(Math.abs(actual[i].matrix[j] - expected[i].matrix[j]) < 0.0005)
      for (let j = 0; j < 3; j++) assert.ok(Math.abs(actual[i].color[j] - expected[i].color[j]) < 0.00001)
    }
  }
}
// 樹冠の複数レベルと距離ヒステリシスも平坦配置と照合する。
const makeCanopies = () => d.groupSpatialInstances(entries.filter((_, i) => i % 11 === 0), 32)
  .map(({ entries: cell }) => d.createCanopyLodCell(cell, near, far, material, near, material, undefined, true, 20, 70, true, true))
const canopyFlat = new d.Group(), canopyGrouped = d.createDistanceLodHierarchy(makeCanopies(), 128)
for (const cell of makeCanopies()) canopyFlat.add(cell)
const canopyRoot = new d.Group()
canopyRoot.add(canopyFlat, canopyGrouped)
canopyRoot.scale.set(2, 1, 0.4)
canopyFlat.rotation.y = canopyGrouped.rotation.y = 0.4
for (const [x, z, zoom] of [[0, 0, 1], [25, 5, 1], [100, 0, 1], [900, 900, 1], [0, 0, 2], [-200, 0, 0.5]]) {
  camera.position.set(x, 4, z); camera.zoom = zoom; camera.updateMatrixWorld(true); canopyRoot.updateMatrixWorld(true)
  const actual = collect(canopyGrouped), expected = collect(canopyFlat)
  assert.equal(actual.length, expected.length, '樹冠の表示数が異なります')
  for (let i = 0; i < actual.length; i++) {
    assert.equal(actual[i].key, expected[i].key)
    for (let j = 0; j < 16; j++) assert.ok(Math.abs(actual[i].matrix[j] - expected[i].matrix[j]) < 0.0005)
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(actual[i].color[j] - expected[i].color[j]) < 0.00001)
  }
}
d.disposeDistanceLodHierarchy(canopyGrouped)
for (const cell of canopyFlat.children) d.disposeCanopyLodCell(cell)
d.disposeDistanceLodHierarchy(grouped)
for (const cell of flat.children) d.disposeUnderstoryLodCell(cell)
near.dispose(); far.dispose(); material.dispose()
console.log('林床階層検証成功 平坦配置との一致・往復・瞬間移動・拡縮・ズーム')
