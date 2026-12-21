import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './aerialRoadMarkings'; export * from './aerialRoadMarkingsData';
    export * from './roadGeometry'; export * from './roadMesh'; export * from './constants';
    export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const marks = d.AERIAL_ROAD_CHEVRON_SECTIONS.flatMap(({ side, direction, marks }) =>
  marks.map(([station, shift]) => ({ station, shift, side, direction })))
assert.equal(marks.length, 123)
assert.equal(new Set(marks.map(m => `${m.station}:${m.side}`)).size, marks.length)
for (const { station, shift, side, direction } of marks) {
  const path = d.getAerialChevronPath(station, shift, side, direction)
  assert.equal(Math.sign(path[1][0] - station), direction)
  for (const [, offset] of path) {
    assert.equal(Math.sign(offset), side)
    assert.ok(Math.abs(offset) < d.getRoadSurfaceWidthAtDistance(station) / 2 - 0.16)
  }
  // 塗装の線幅を含め、両脚が路端白線の内側に収まることを確認する。
  for (let i = 1; i < path.length; i++) {
    const [a, u] = path[i - 1], [b, v] = path[i]
    const length = Math.hypot(b - a, v - u)
    const ds = -(v - u) / length * 0.17, du = (b - a) / length * 0.17
    for (const [s, x] of [[a, u], [b, v]]) for (const sign of [-1, 1]) {
      const offset = Math.abs(x + sign * du), half = d.getRoadWidthAtDistance(s + sign * ds) / 2
      assert.ok(offset > 0.07 && offset < half - 0.22, `路端白線との重なり ${station}m`)
    }
  }
}
const geometry = d.createAerialRoadChevronGeometry(d.ROAD_RENDER_POINTS)
const position = geometry.getAttribute('position'), indices = geometry.getIndex()
assert.equal(position.count, marks.length * 8)
assert.equal(indices.count, marks.length * 12)
assert.ok([...position.array].every(Number.isFinite))
const material = new d.MeshBasicMaterial({ side: d.DoubleSide })
let checked = 0
// 各区間の全矢羽を、対応する道路メッシュへの光線で照合する。
for (const section of d.AERIAL_ROAD_CHEVRON_SECTIONS) {
  const from = section.marks[0][0] - 5, to = section.marks.at(-1)[0] + 5
  const local = d.ROAD_RENDER_POINTS.filter(p => p.distanceMeters >= from && p.distanceMeters <= to)
  const road = d.createRoadGeometry(local), mesh = new d.Mesh(road, material)
  mesh.updateMatrixWorld()
  for (const [station] of section.marks) {
    const markIndex = marks.findIndex(m => m.station === station && m.side === section.side)
    for (let face = 0; face < 4; face++) {
      const offset = markIndex * 12 + face * 3
      const center = new d.Vector3()
      for (let j = 0; j < 3; j++) center.add(new d.Vector3().fromBufferAttribute(position, indices.getX(offset + j)))
      center.multiplyScalar(1 / 3)
      const ray = new d.Raycaster(center.clone().add(new d.Vector3(0, 2, 0)), new d.Vector3(0, -1, 0))
      const hit = ray.intersectObject(mesh)[0]
      assert.ok(hit && Math.abs(center.y - hit.point.y - 0.045) < 0.012, `路面との接続 ${station}m`)
      checked++
    }
  }
  road.dispose()
}
geometry.dispose(); material.dispose()
console.log(`航空画像の矢羽検証成功: ${marks.length}個 / ${checked}面 / 道路面との高さ照合`)
