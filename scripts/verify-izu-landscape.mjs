import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: "export * from './izuLandscape'; export * from './izuElevationData'; export { prepareMobileGraphics } from './mobileGraphics'; export { Vector3, Matrix4, Frustum, PerspectiveCamera, Group, Mesh, MeshBasicMaterial } from 'three'",
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const { IZU_GRID: grid, IZU_HEIGHTS: heights } = d
assert.equal(heights.length, grid.width * grid.height)
assert.equal(grid.step, 250)
const valid = [...heights].filter(h => h !== -32768 && h !== -32767)
assert.ok(valid.length > 25000 && Math.max(...valid) > 2800 && Math.max(...valid) < 3200)
const lake = JSON.parse(await readFile(new URL('../docs/data/ashi-lake-boundary.json', import.meta.url), 'utf8'))
const inLake = (x, z) => {
  let inside = false
  for (let i = 0, j = lake.points.length - 1; i < lake.points.length; j = i++) {
    const [ax, az] = lake.points[i], [bx, bz] = lake.points[j]
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
  }
  return inside
}
let lakeSamples = 0
for (let z = 0; z < grid.height; z++) for (let x = 0; x < grid.width; x++) {
  if (!inLake(grid.minX + x * grid.step, grid.minZ + z * grid.step)) continue
  assert.equal(heights[z * grid.width + x], lake.heightMeters * 2, '芦ノ湖面の標高が一致しません')
  lakeSamples++
}
assert.ok(lakeSamples > 100)
assert.ok(d.IZU_INTERPOLATED_INDICES.length > 0 && d.IZU_INTERPOLATED_INDICES.every(i => heights[i] > -32767))
const geometry = d.createIzuGeometry(), p = geometry.getAttribute('position'), color = geometry.getAttribute('color')
assert.equal(p.count, heights.length); assert.equal(color.count, p.count)
assert.ok(p.array.every(Number.isFinite) && color.array.every(Number.isFinite))
for (let z = 24; z < grid.height - 24; z++) for (let x = 24; x < grid.width - 24; x++) {
  const i = z * grid.width + x
  assert.equal(p.getX(i), grid.minX + x * grid.step)
  assert.equal(p.getZ(i), grid.minZ + z * grid.step)
  const height = heights[i] <= -32767 ? 0 : Math.max(0, heights[i] / 2)
  assert.ok(Math.abs(p.getY(i) - (height - 73.09)) < 0.001)
}
const index = geometry.index
assert.ok(index && index.count / 3 > 30000 && index.count / 3 < 100000)
const faces = new Set()
for (let i = 0; i < index.count; i += 3) faces.add([index.getX(i), index.getX(i + 1), index.getX(i + 2)].join(','))
let chunks
const chunksBySize = new Map()
for (const chunkSize of [20, 40, 80]) {
  const candidateChunks = d.createIzuChunks(geometry, chunkSize)
  chunksBySize.set(chunkSize, candidateChunks)
  assert.ok(candidateChunks.length > 0)
  const remainingFaces = new Set(faces)
  for (const chunk of candidateChunks) {
    assert.equal(chunk.geometry.getAttribute('position'), p)
    const ci = chunk.geometry.index
    for (let i = 0; i < ci.count; i += 3) {
      const vertices = [ci.getX(i), ci.getX(i + 1), ci.getX(i + 2)]
      assert.ok(remainingFaces.delete(vertices.join(',')), '重複または追加された面があります')
      for (const v of vertices) assert.ok(chunk.bounds.containsPoint(new d.Vector3().fromBufferAttribute(p, v)))
    }
  }
  assert.equal(remainingFaces.size, 0, `${chunkSize}セル区画で面が失われました`)
  if (chunkSize === 40) chunks = candidateChunks
}
assert.ok(chunks.length > 10)
for (const chunkSize of [20, 40, 80]) {
  let culled = 0, visible = 0
  for (let i = 0; i < 16; i++) {
    const camera = new d.PerspectiveCamera(65, 16 / 9, 0.1, 4000)
    camera.position.set(i * 550, (i % 4) * 100 + 2, -i * 100)
    camera.rotation.order = 'YXZ'
    camera.rotation.set((i % 3 - 1) * 0.3, i * Math.PI / 8, (i % 2) * 0.1)
    camera.updateMatrixWorld()
    const frustum = new d.Frustum().setFromProjectionMatrix(new d.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const chunk of chunksBySize.get(chunkSize)) {
      if (d.isIzuChunkVisible(chunk.bounds, camera.position, frustum)) { visible++; continue }
      culled++
      const ci = chunk.geometry.index
      const outside = frustum.planes.slice(0, 4).some(plane => {
        for (let j = 0; j < ci.count; j++) {
          const v = ci.getX(j), q = d.getIzuProjection(p.getX(v), p.getY(v), p.getZ(v), camera.position)
          if (plane.distanceToPoint(new d.Vector3(...q)) >= 0) return false
        }
        return true
      })
      assert.ok(outside, `${chunkSize}セル区画で投影後に見える地形を除外しました`)
    }
  }
  assert.ok(culled > 0 && visible > 0)
}
for (let i = 0; i < index.count; i += 3) {
  const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
  assert.ok([a, b, c].every(n => heights[n] !== -32768), '欠測を海面として接続しています')
  assert.ok([a, b, c].some(n => heights[n] !== -32767), '海上に陸地面があります')
  const up = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a))
    - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))
  assert.ok(up > 0, '面の向きが反転しています')
}
for (const camera of [new d.Vector3(0, 2, 0), new d.Vector3(2400, 220, 600)]) {
  for (const [x, y, z] of [[45000, 1333, 13500], [53000, 1200, -24000], [35000, 100, 30000]]) {
    const q = d.getIzuProjection(x, y, z, camera)
    const distance = Math.hypot(x - camera.x, z - camera.z)
    const projected = Math.hypot(q[0] - camera.x, q[2] - camera.z)
    const drop = 0.85 * distance ** 2 / 12742000
    assert.ok(projected >= 2800 && projected <= 3500)
    assert.ok(Math.abs((q[1] - camera.y) / projected - (y - camera.y - drop) / distance) < 1e-10)
    const limited = new d.Vector3(...d.getIzuProjection(x, y, z, camera, 500))
    const original = new d.Vector3(...q).sub(camera), reduced = limited.sub(camera)
    assert.ok(reduced.length() <= 500.000001)
    assert.ok(original.normalize().distanceTo(reduced.normalize()) < 1e-10, '遠クリップ調整で見かけの方向が変化しました')
  }
}
assert.equal(d.getIzuMaxDistance(4000, 1), 3920)
assert.equal(d.getIzuMaxDistance(4000, 2), 1960)
assert.equal(d.getIzuMaxDistance(500, 1), 490)
const camera = new d.Vector3(), material = d.createIzuMaterial(camera), sea = d.createIzuSeaHorizon(camera)
const group = new d.Group(), mobileMaterial = new d.MeshBasicMaterial()
for (const g of [geometry, ...chunks.map(c => c.geometry)]) group.add(new d.Mesh(g, mobileMaterial))
const prepared = d.prepareMobileGraphics(group)
const attributes = new Set([p, color, index, ...chunks.map(c => c.geometry.index)])
assert.equal(prepared.estimatedStaticBytes, [...attributes].reduce((n, a) => n + a.array.byteLength, 0),
  'モバイル処理で共有頂点が複製されました')
assert.equal(group.children[0].geometry, geometry)
prepared.dispose(); mobileMaterial.dispose()
for (const m of [material, sea.material]) {
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <opaque_fragment>' }
  m.onBeforeCompile(shader)
  assert.equal(shader.uniforms.uIzuCamera.value, camera)
  assert.equal(shader.uniforms.uIzuMaxDistance.value, 3920)
  assert.ok(shader.vertexShader.includes('transformed'))
}
assert.ok(sea.material.transparent && !sea.material.depthWrite && sea.material.forceSinglePass)
assert.ok(sea.geometry.index.count > 0)
geometry.dispose(); for (const chunk of chunks) chunk.geometry.dispose()
material.dispose(); sea.geometry.dispose(); sea.material.dispose()
console.log('伊豆遠景検証成功: 公開標高・海岸面・投影角・海面・シェーダー')
