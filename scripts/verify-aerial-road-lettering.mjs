import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './aerialRoadLettering'; export * from './aerialRoadLetteringData';
    export * from './aerialCurveMarkings'; export * from './roadGeometry'; export * from './roadMesh';
    export * from './constants'; export * from './routeSpatialIndex';
    export { Mesh, MeshBasicMaterial, Raycaster, Vector3, DoubleSide } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
for (const section of d.AERIAL_LETTERING_SECTIONS) {
  const { start, offset, step, width, height, alpha } = section
  const mask = alpha.flat()
  assert.equal(mask.length, width * height)
  assert.ok(mask.includes(0) && mask.includes(255))
  let paint = 0, clearance = Infinity
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    if (mask[row * width + col] < 8) continue
    const { x, z } = d.getAerialCurveMarkingPosition(start + (col + 0.5) * step, offset + (row + 0.5) * step)
    const p = d.getNearestRouteProjection(x, z, points, index)
    clearance = Math.min(clearance, d.getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2 - Math.abs(p.signedLateralDistance))
    paint++
  }
  assert.ok(paint > 100 && clearance > 0.1, `塗装の舗装端余裕 ${clearance}m`)
  const geometry = d.createAerialRoadLetteringGeometry(points, index, section)
  const texture = d.createAerialRoadLetteringTexture(section)
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), indices = geometry.getIndex()
  assert.ok([...position.array].every(Number.isFinite))
  assert.ok([...uv.array].every(n => n >= 0 && n <= 1))
  assert.equal(texture.image.data.length, texture.image.width * texture.image.height * 4)
  assert.equal(texture.image.width / width, texture.image.height / height)
  const road = d.createRoadGeometry(points.filter(p => p.distanceMeters >= start - 5 && p.distanceMeters <= start + width * step + 5))
  const material = new d.MeshBasicMaterial({ side: d.DoubleSide }), mesh = new d.Mesh(road, material)
  mesh.updateMatrixWorld()
  let checked = 0
  for (let i = 0; i < indices.count; i += 3) {
    const center = new d.Vector3()
    let u = 0, v = 0
    for (let j = 0; j < 3; j++) {
      const k = indices.getX(i + j)
      center.add(new d.Vector3().fromBufferAttribute(position, k))
      u += uv.getX(k) / 3; v += uv.getY(k) / 3
    }
    if (mask[Math.min(height - 1, Math.floor(v * height)) * width + Math.min(width - 1, Math.floor(u * width))] < 8) continue
    center.multiplyScalar(1 / 3)
    const hit = new d.Raycaster(center.clone().add(new d.Vector3(0, 2, 0)), new d.Vector3(0, -1, 0)).intersectObject(mesh)[0]
    assert.ok(hit && Math.abs(center.y - hit.point.y - 0.012) < 0.008, `路面との接続 ${i / 3}`)
    checked++
  }
  assert.ok(checked > 50)
  geometry.dispose(); texture.dispose(); road.dispose(); material.dispose()
  console.log(`航空画像の路面文字検証成功: ${paint}画素 / ${checked}面 / 舗装端余裕 ${clearance.toFixed(2)}m`)
}
