import { BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, Object3D } from 'three'
import { getForestLandUseCoverage } from './landUseTint'
import { getHorizonPlacementHeight, getHorizonSeamBounds } from './shizuokaHorizon'
import { HORIZON_GRID as grid } from './shizuokaHorizonData'
import { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
import type { RoadPoint } from './route'
import type { SpatialInstance } from './spatialInstances'

// 100m森林区分に沿う遠景の林冠。樹木の位置と形は推定値。
export const HORIZON_WOODLAND_SPACING = 16
export const HORIZON_WOODLAND_DRAW_DISTANCE = 1800
const random = (x: number, z: number, seed: number) => {
  let n = Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d) ^ Math.imul(seed, 0x165667b1)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const smooth = (n: number) => {
  const t = Math.max(0, Math.min(1, n))
  return t * t * (3 - 2 * t)
}

export const createHorizonWoodland = (points: readonly RoadPoint[]) => {
  const bounds = getHorizonSeamBounds(points), index = createRouteSegmentIndex(points)
  const instances: SpatialInstance[] = [], transform = new Object3D()
  const maxX = grid.minX + (grid.width - 1) * grid.step
  for (let iz = 0; grid.minZ + iz * HORIZON_WOODLAND_SPACING < bounds.z - 40; iz++) {
    for (let ix = 0; grid.minX + ix * HORIZON_WOODLAND_SPACING < maxX; ix++) {
      const x = grid.minX + (ix + 0.5 + (random(ix, iz, 1) - 0.5) * 0.8) * HORIZON_WOODLAND_SPACING
      const z = grid.minZ + (iz + 0.5 + (random(ix, iz, 2) - 0.5) * 0.8) * HORIZON_WOODLAND_SPACING
      const coverage = getForestLandUseCoverage(x, z)
      if (coverage < 0.72) continue
      const edge = Math.min(x - grid.minX, maxX - x, z - grid.minZ)
      const edgeWeight = smooth(edge / 140)
      const distance = z > bounds.z - 380 ? getNearestRouteProjection(x, z, points, index).nearestDistance : Infinity
      const transition = smooth((distance - 300) / 70)
      if (random(ix, iz, 3) > edgeWeight * transition * smooth((coverage - 0.65) / 0.3)) continue
      const y = getHorizonPlacementHeight(x, z, bounds, points, index)
      if (y === null) continue
      const size = 0.8 + random(ix, iz, 4) * 0.45
      transform.position.set(x, y - 0.35, z)
      transform.rotation.set(0, random(ix, iz, 5) * Math.PI * 2, 0)
      transform.scale.set(size, size * (0.83 + random(ix, iz, 6) * 0.3), size)
      transform.updateMatrix()
      const shade = 0.82 + random(ix, iz, 7) * 0.24
      instances.push({ matrix: transform.matrix.clone(), color: new Color().setRGB(shade, shade, shade) })
    }
  }
  return instances
}

export const createHorizonWoodlandGeometry = () => {
  const positions: number[] = [], colors: number[] = []
  const add = (source: BufferGeometry, color: string) => {
    const geometry = source.index ? source.toNonIndexed() : source
    const p = geometry.getAttribute('position'), base = new Color(color)
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i))
      const light = 0.86 + 0.14 * smooth((p.getY(i) - 4) / 9)
      colors.push(base.r * light, base.g * light, base.b * light)
    }
    if (geometry !== source) geometry.dispose()
    source.dispose()
  }
  add(new CylinderGeometry(0.16, 0.36, 6, 4).translate(0, 3, 0), '#67563c')
  add(new IcosahedronGeometry(1, 0).scale(5.1, 4.4, 4.6).translate(0, 8.1, 0), '#47703b')
  add(new IcosahedronGeometry(1, 0).scale(3.4, 3.3, 3.6).translate(2.8, 7.4, 1.4), '#527943')
  add(new IcosahedronGeometry(1, 0).scale(3.4, 3.1, 3.4).translate(-2.7, 7.1, -1.2), '#3e6737')
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}
