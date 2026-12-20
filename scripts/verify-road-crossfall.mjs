import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: `
      export * from './roadMesh'
      export * from './roadCrossfall'
      export { ROAD_RENDER_POINTS, getRouteMiterNormal } from './roadGeometry'
      export { getRoadSurfaceWidthAtDistance } from './constants'
      export { WHITE_CENTERLINE_SECTIONS } from './roadMeshSampling'
      export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'
    `,
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
assert.equal(d.ROAD_CROSSFALL, 0.02)
assert.equal(d.getRoadCrossfallHeight(0), 0)
assert.equal(d.getRoadCrossfallHeight(3), -0.06)
assert.equal(d.getRoadCrossfallHeight(-3), -0.06)

for (const base of [0, d.WHITE_CENTERLINE_SECTIONS[0].fromDistanceMeters + 1]) {
  const points = [0, 10].map((v) => ({ distanceMeters: base + v, x: 0, y: v * 0.05, z: v }))
  const geometry = d.createRoadGeometry(points)
  const material = new d.MeshBasicMaterial({ side: d.DoubleSide })
  const mesh = new d.Mesh(geometry, material)
  mesh.updateMatrixWorld()
  const half = d.getRoadSurfaceWidthAtDistance(base) / 2
  for (const offset of [-half + 0.01, -2, -0.07, 0, 0.07, 2, half - 0.01]) {
    const ray = new d.Raycaster(new d.Vector3(-offset, 5, 5), new d.Vector3(0, -1, 0))
    const hit = ray.intersectObject(mesh)[0]
    const expected = 0.25 + d.ROAD_SURFACE_Y_OFFSET_METERS + d.getRoadCrossfallHeight(offset)
    assert.ok(hit && Math.abs(hit.point.y - expected) < 1e-6, `横断面が不正です ${offset}m`)
  }
  assert.equal(geometry.groups.length, base === 0 ? 2 : 1, '中央線の材質区分が不正です')
  geometry.dispose(); material.dispose()
}

// 実ルートの描画断面でも中心高と左右端の高さを照合する。
const points = d.ROAD_RENDER_POINTS.filter((p) => p.distanceMeters >= 3100 && p.distanceMeters <= 3200)
const geometry = d.createRoadGeometry(points)
const positions = geometry.getAttribute('position')
points.forEach((p, index) => {
  const half = d.getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2
  for (const [column, offset] of [[0, half], [2, 0], [4, -half]]) {
    const y = positions.getY(index * 5 + column)
    assert.ok(Math.abs(y - p.y - d.ROAD_SURFACE_Y_OFFSET_METERS - d.getRoadCrossfallHeight(offset)) < 1e-5)
  }
})
geometry.dispose()
console.log('道路横断勾配検証成功: 中心高維持 / 左右2% / 描画・衝突共通面 / 中央線材質')
