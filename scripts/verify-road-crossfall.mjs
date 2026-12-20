import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './roadMesh'; export * from './roadCrossfall'; export * from './roadGeometry';
    export { getShizuokaRoadsideGroundHeight } from './shizuokaTerrain'
    export { getRoadSurfaceWidthAtDistance } from './constants'
    export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
assert.equal(d.getRoadCrossfallHeight(3, 0), -0.06)
assert.equal(d.getRoadCrossfallHeight(-3, 0), -0.06)

let banked = 0, positive = 0, negative = 0, oldError = 0, newError = 0, samples = 0
let oldHeightError = 0, newHeightError = 0
for (let s = 5; s < 6980; s += 10) {
  const [crown, bank] = d.getRoadCrossfallCoefficients(s)
  assert.ok(crown >= 0 && crown <= 0.02 && Math.abs(bank) <= 0.08)
  assert.equal(d.getRoadCrossfallHeight(0, s), 0)
  if (Math.abs(bank) > 0.02) { banked++; if (bank > 0) positive++; else negative++ }
  if (s >= 5650 && s <= 5780) {
    assert.equal(crown, 0.02); assert.equal(bank, 0)
    continue
  }
  const p = d.getRoadRenderPointAtDistance(s), nx = -Math.cos(p.heading), nz = Math.sin(p.heading)
  const ground = (offset) => d.getShizuokaRoadsideGroundHeight(p.x + nx * offset, p.z + nz * offset)
  const left = ground(2), right = ground(-2), center = ground(0)
  if (left === null || right === null || center === null) continue
  // 生成に使っていない5mずらした断面で公開地表の左右差を比較する。
  const measured = (left - right) / 4
  oldError += measured ** 2
  newError += (measured - bank) ** 2
  for (const [offset, elevation] of [[2, left], [-2, right]]) {
    oldHeightError += (elevation - center + Math.abs(offset) * 0.02) ** 2
    newHeightError += (elevation - center - d.getRoadCrossfallHeight(offset, s)) ** 2
  }
  samples++
}
assert.ok(banked > 100 && positive > 30 && negative > 30, '両方向の片勾配が不足しています')
assert.ok(newError < oldError * 0.65, '公開地表の左右差への近似が改善していません')
assert.ok(newHeightError < oldHeightError * 0.75, '横断面の高さの近似が改善していません')

// 実ルートの道路メッシュと衝突用の面に使う頂点を左右で照合する。
for (const station of [0, 696, 1200, 2288, 3200, 4560, 5700, 6640]) {
  const points = d.ROAD_RENDER_POINTS.filter(p => p.distanceMeters >= station && p.distanceMeters <= station + 1)
  const geometry = d.createRoadGeometry(points)
  const positions = geometry.getAttribute('position')
  points.forEach((p, index) => {
    const half = d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
    for (const [column, offset] of [[0, half], [1, 0.07], [2, 0], [3, -0.07], [4, -half]]) {
      const y = positions.getY(index * 5 + column)
      assert.ok(Math.abs(y - p.y - d.ROAD_SURFACE_Y_OFFSET_METERS
        - d.getRoadCrossfallHeight(offset, p.distanceMeters)) < 0.00002)
    }
  })
  const material = new d.MeshBasicMaterial({ side: d.DoubleSide })
  const mesh = new d.Mesh(geometry, material)
  mesh.updateMatrixWorld()
  const indices = geometry.getIndex()
  for (let i = 0; i < Math.min(indices.count, 24); i += 3) {
    const vertices = [0, 1, 2].map(j => new d.Vector3().fromBufferAttribute(positions, indices.getX(i + j)))
    const center = vertices[0].clone().add(vertices[1]).add(vertices[2]).multiplyScalar(1 / 3)
    const ray = new d.Raycaster(center.clone().add(new d.Vector3(0, 10, 0)), new d.Vector3(0, -1, 0))
    const hits = ray.intersectObject(mesh)
    assert.ok(hits.some(hit => Math.abs(hit.point.y - center.y) < 0.0001),
      `道路面への接地が一致しません ${station}m / 三角形${i / 3}`)
    // 急な交差部では道路面同士が重なる。最上面との差も検査する。
    assert.ok(Math.abs(hits[0].point.y - center.y) < (station === 6640 ? 0.02 : 0.0001),
      `道路面の重なりが過大です ${station}m`)
  }
  material.dispose()
  geometry.dispose()
}
for (let s = 10; s < 6980; s += 10) {
  for (const offset of [-3, 3]) {
    assert.ok(Math.abs(d.getRoadCrossfallHeight(offset, s - 0.00001)
      - d.getRoadCrossfallHeight(offset, s + 0.00001)) < 0.000001, '横断勾配が不連続です')
  }
}
console.log(`道路横断検証成功: 片勾配${banked}断面 / 符号別${positive}・${negative} / 地表左右差RMSE ${Math.sqrt(oldError / samples).toFixed(4)}→${Math.sqrt(newError / samples).toFixed(4)}`)
