import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: "export * from './forestGeometry'",
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const forest = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const geometries = [
  ['針葉樹幹', forest.createTreeWoodGeometry(false)],
  ['広葉樹幹と枝', forest.createTreeWoodGeometry(true)],
  ['針葉樹冠', forest.createConiferCanopyGeometry()],
  ['広葉樹冠', forest.createBroadleafCanopyGeometry()],
]
const counts = []
for (const [name, geometry] of geometries) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  assert.ok(position.count > 0 && position.count === normal.count && position.count === uv.count, name)
  for (const attribute of [position, normal, uv]) {
    assert.ok([...attribute.array].every(Number.isFinite), `${name}に非有限値があります`)
  }
  const index = geometry.getIndex()
  if (index) assert.ok([...index.array].every((i) => i >= 0 && i < position.count), name)
  const triangles = (index ? index.count : position.count) / 3
  assert.ok(Number.isInteger(triangles) && triangles > 0, name)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  assert.ok(box.min.y >= -0.25 && box.max.y <= 4.1, `${name}の高さが範囲外です`)
  assert.ok(box.min.x >= -1.6 && box.max.x <= 1.6 && box.min.z >= -1.6 && box.max.z <= 1.6, name)
  counts.push(triangles)
  geometry.dispose()
}
assert.ok(counts[1] > counts[0], '広葉樹の枝がありません')
assert.ok(counts[0] <= 50 && counts[1] <= 170, '幹の三角形数が予算を超えています')
const root = forest.createTreeWoodGeometry(false)
const rootPositions = root.getAttribute('position')
const radii = Array.from({ length: 5 }, (_, i) => Math.hypot(rootPositions.getX(i), rootPositions.getZ(i)))
assert.ok(Math.min(...radii) > 0.30 && Math.max(...radii) - Math.min(...radii) > 0.02, '根元の張り出しが不足しています')
root.dispose()
for (const branches of [false, true]) {
  const full = forest.createTreeWoodGeometry(branches)
  const distant = forest.createTreeWoodGeometry(branches, true)
  const triangles = geometry => geometry.index.count / 3
  assert.ok(triangles(distant) <= triangles(full) * 0.4, '遠景の幹と枝の面数が多すぎます')
  for (const name of ['position', 'normal', 'uv']) {
    const attribute = distant.getAttribute(name)
    assert.equal(attribute.count, distant.getAttribute('position').count)
    assert.ok([...attribute.array].every(Number.isFinite))
  }
  full.computeBoundingBox()
  distant.computeBoundingBox()
  assert.ok(Math.abs(full.boundingBox.min.y - distant.boundingBox.min.y) < 0.001)
  assert.ok(Math.abs(full.boundingBox.max.y - distant.boundingBox.max.y) < 0.001)
  for (const axis of ['x', 'z']) {
    assert.ok(Math.abs(full.boundingBox.min[axis] - distant.boundingBox.min[axis]) < 0.12)
    assert.ok(Math.abs(full.boundingBox.max[axis] - distant.boundingBox.max[axis]) < 0.12)
  }
  full.dispose()
  distant.dispose()
}
assert.ok(counts[2] <= 1050 && counts[3] <= 700, '樹冠の三角形数が予算を超えています')
for (const [create, fullCount] of [[forest.createConiferCanopyGeometry, counts[2]], [forest.createBroadleafCanopyGeometry, counts[3]]]) {
  const geometry = create(true)
  const position = geometry.getAttribute('position')
  const triangles = (geometry.index?.count ?? position.count) / 3
  assert.ok(triangles > 180 && triangles < fullCount * 0.75, '林内樹冠の三角形数が範囲外です')
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const attribute = geometry.getAttribute(name)
    assert.equal(attribute.count, position.count)
    assert.ok([...attribute.array].every(Number.isFinite))
  }
  geometry.computeBoundingBox()
  assert.ok(geometry.boundingBox.max.y >= 3 && geometry.boundingBox.max.y <= 4.1)
  geometry.dispose()
}
console.log(`樹木形状検証成功: ${geometries.map(([name], i) => `${name}${counts[i]}三角形`).join(' / ')}`)
