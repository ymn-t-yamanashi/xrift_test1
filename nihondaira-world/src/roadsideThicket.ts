import { BufferGeometry, Color, Float32BufferAttribute, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { OBSERVED_THEATRE_MUSEUM_SIGN } from './roadFixtures'
import { HISTORIC_PEDESTRIAN_BRIDGE } from './route'
import { isNearJunctionArea } from './plateauJunction'
import { isNearMappedBuilding } from './mappedBuildings'
import { getTerrainPlacementHeight } from './terrainPlacement'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
import { getTerrainHeight } from './terrainHeight'
import type { RoadPoint } from './route'
import { BROADLEAF_LEAF_UV } from './broadleafSurface'

// Street Viewで路肩近くの密な植生が見える範囲。境界・密度は目視近似。
export const THICKET_SECTIONS = [
  { fromMeters: 1180, toMeters: 1220 },
  { fromMeters: 3675, toMeters: 3730 },
  { fromMeters: 4185, toMeters: 4245 },
] as const

export const createThicketInstances = (plants: ReturnType<typeof createRoadsideThicket>) =>
  plants.map(({ position, scale, heightScale, yaw, tint }) => ({
    matrix: new Matrix4().compose(new Vector3(...position),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(scale, scale * heightScale, scale)),
    color: new Color(tint),
  }))

export const createThicketGeometry = () => {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = []
  const green = new Color('#496636'), tips = new Color('#688342'), bark = new Color('#655039')
  const add = (p: Vector3, c: Color, u = BROADLEAF_LEAF_UV, v = BROADLEAF_LEAF_UV) => {
    positions.push(p.x, p.y, p.z); colors.push(c.r, c.g, c.b); uvs.push(u, v)
  }
  const lobe = new IcosahedronGeometry(1, 0)
  const lobePositions = lobe.getAttribute('position')
  const lobeUvs = lobe.getAttribute('uv')
  const smoothLobes: Array<{ first: number; center: Vector3; scale: Vector3 }> = []
  const stem = (start: Vector3, end: Vector3, radius: number) => {
    const axis = end.clone().sub(start).normalize()
    const u = new Vector3(1, 0, 0).cross(axis).normalize()
    const v = axis.clone().cross(u).normalize()
    const ring = (center: Vector3, r: number, angle: number) =>
      center.clone().addScaledVector(u, Math.cos(angle) * r).addScaledVector(v, Math.sin(angle) * r)
    for (let i = 0; i < 4; i += 1) {
      const a = i * Math.PI / 2, b = (i + 1) * Math.PI / 2
      const p = ring(start, radius, a), q = ring(start, radius, b)
      const r = ring(end, radius * 0.35, a), s = ring(end, radius * 0.35, b)
      for (const point of [p, q, r, q, s, r]) add(point, bark)
    }
  }
  const leafCluster = (center: Vector3, angle: number, size: number, shade: number) => {
    const seed = smoothLobes.length
    smoothLobes.push({ first: positions.length / 3, center, scale: new Vector3(size, size * 0.78, size) })
    const color = green.clone().lerp(tips, shade)
    for (let i = 0; i < lobePositions.count; i += 1) {
      add(new Vector3(lobePositions.getX(i) * size, lobePositions.getY(i) * size * 0.78,
        lobePositions.getZ(i) * size).add(center), color.clone().multiplyScalar(0.88 + lobePositions.getY(i) * 0.12),
      lobeUvs.getX(i) * (seed % 2 ? 1 : -1) + seed * 0.173, lobeUvs.getY(i) + seed * 0.287)
    }
    for (let leaf = 0; leaf < 5; leaf += 1) {
      const a = angle + (leaf - 2) * 0.75
      const forward = new Vector3(Math.cos(a), 0.22 + leaf * 0.06, Math.sin(a)).normalize()
      const across = new Vector3(-Math.sin(a), 0, Math.cos(a))
      const base = center.clone().addScaledVector(forward, size * 0.55)
      const tip = center.clone().addScaledVector(forward, size + 0.13 + (leaf % 2) * 0.035)
      const mid = base.clone().lerp(tip, 0.52)
      const left = mid.clone().addScaledVector(across, 0.045)
      const right = mid.clone().addScaledVector(across, -0.045)
      const ridge = mid.clone().add(new Vector3(0, 0.014, 0))
      const leafColor = green.clone().lerp(tips, 0.3 + (leaf % 3) * 0.2)
      for (const p of [base, left, ridge, left, tip, ridge, tip, right, ridge, right, base, ridge]) add(p, leafColor)
    }
  }
  for (let branch = 0; branch < 7; branch += 1) {
    const angle = branch * 2.39996
    const radius = branch === 0 ? 0.05 : 0.32 + (branch % 3) * 0.09
    const center = new Vector3(Math.cos(angle) * radius, 0.75 + (branch % 4) * 0.15, Math.sin(angle) * radius)
    stem(new Vector3(0, 0, 0), center, 0.018)
    leafCluster(center, angle, 0.24, (branch % 3) * 0.19)
    if (branch > 0) {
      const low = new Vector3(Math.cos(angle + 0.3) * radius * 0.85,
        0.25 + (branch % 3) * 0.12, Math.sin(angle + 0.3) * radius * 0.85)
      leafCluster(low, angle + 0.3, 0.19, 0.12 + (branch % 3) * 0.12)
    }
  }
  lobe.dispose()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal')
  for (const { first, center, scale } of smoothLobes) {
    for (let i = 0; i < lobePositions.count; i += 1) {
      const n = new Vector3(position.getX(first + i), position.getY(first + i), position.getZ(first + i))
        .sub(center).divide(scale).divide(scale).normalize()
      normal.setXYZ(first + i, n.x, n.y, n.z)
    }
  }
  geometry.computeBoundingSphere()
  return geometry
}

// 道路脇の低木は配置原点を株の中心に置く。近景は枝葉を共有する。
export const createRoadsideShrubGeometry = () => {
  const geometry = createThicketGeometry()
  geometry.scale(0.97, 0.85, 0.97)
  geometry.translate(0, -0.48, 0)
  return geometry
}

// 遠景では葉群を少数の丸い房にまとめ、近景と同じ範囲に収める。
export const createDistantRoadsideShrubGeometry = () => {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], uvs: number[] = []
  const lobe = new IcosahedronGeometry(1, 0)
  const p = lobe.getAttribute('position'), uv = lobe.getAttribute('uv')
  const palette = [new Color('#496636'), new Color('#58743c'), new Color('#627e42')]
  for (let branch = 0; branch < 7; branch++) {
    const angle = branch * 2.39996
    const radius = branch === 0 ? 0.04 : 0.42
    const center = new Vector3(Math.cos(angle) * radius, 0.01 + (branch % 3) * 0.19, Math.sin(angle) * radius)
    const size = new Vector3(0.42, 0.36, 0.42)
    const color = palette[branch % palette.length]
    for (let i = 0; i < p.count; i++) {
      const v = new Vector3(p.getX(i), p.getY(i), p.getZ(i))
      const n = v.clone().divide(size).normalize()
      const point = v.clone().multiply(size).add(center)
      const shade = 0.88 + v.y * 0.12
      positions.push(point.x, point.y, point.z)
      normals.push(n.x, n.y, n.z)
      colors.push(color.r * shade, color.g * shade, color.b * shade)
      uvs.push(uv.getX(i) + branch * 0.173, uv.getY(i) + branch * 0.287)
    }
  }
  lobe.dispose()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.computeBoundingSphere()
  return geometry
}

// 道肩の低木は地面を原点にする。遠景形状も同じ座標へ戻して共有する。
export const createDistantThicketGeometry = () => {
  const geometry = createDistantRoadsideShrubGeometry()
  geometry.translate(0, 0.48, 0)
  geometry.scale(1 / 0.97, 1 / 0.85, 1 / 0.97)
  return geometry
}

export const createRoadsideThicket = (points: readonly RoadPoint[]) => {
  const index = createRouteSegmentIndex(points)
  const plants: Array<{ position: [number, number, number]; distanceMeters: number; side: number; scale: number; heightScale: number; yaw: number; tint: string }> = []
  let state = 974231
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const sign = OBSERVED_THEATRE_MUSEUM_SIGN
  const signPoint = getRoadRenderPointAtDistance(sign.distanceMeters, points)
  const signX = signPoint.x - Math.cos(signPoint.heading) * sign.lateralOffsetMeters * sign.side
  const signZ = signPoint.z + Math.sin(signPoint.heading) * sign.lateralOffsetMeters * sign.side
  const tints = ['#ffffff', '#e4edcc', '#eaf0db', '#d9e5cf', '#f0e6c6']
  for (const section of THICKET_SECTIONS) {
    for (const side of [-1, 1]) for (const row of [0, 1]) {
      let distanceMeters = section.fromMeters + 0.5 + random() * 0.7
      while (distanceMeters < section.toMeters - 0.5) {
        const point = getRoadRenderPointAtDistance(distanceMeters, points)
        const edgeBlend = Math.min(1, (distanceMeters - section.fromMeters) / 6,
          (section.toMeters - distanceMeters) / 6)
        const coverage = edgeBlend * edgeBlend * (3 - 2 * edgeBlend)
        const scale = (0.7 + random() * 0.55) * (0.65 + 0.35 * coverage)
        const edge = getRoadSurfaceWidthAtDistance(distanceMeters) / 2
        const extra = row === 0 ? 0.92 * scale + 0.16 + random() * 0.16 : 1.85 + random() * 0.70
        const nx = -Math.cos(point.heading) * side, nz = Math.sin(point.heading) * side
        const x = point.x + nx * (edge + extra), z = point.z + nz * (edge + extra)
        const projection = getNearestRouteProjection(x, z, points, index)
        const otherEdge = getRoadSurfaceWidthAtDistance(projection.nearestDistanceMeters) / 2
        // 樹冠が近接する別の道路へ侵入する配置も除く。
        if (random() < coverage && Math.abs(distanceMeters - HISTORIC_PEDESTRIAN_BRIDGE.distanceMeters) > 2.5
          && !isNearJunctionArea(x, z, 0.2)
          && !isNearMappedBuilding(x, z, 0.92 * scale)
          && projection.nearestDistance > otherEdge + 0.92 * scale
          && Math.hypot(x - signX, z - signZ) > sign.widthMeters / 2 + 0.92 * scale) {
          const ground = getTerrainHeight(x, z, points, index)
          const y = getTerrainPlacementHeight(x, z, points, index, ground) - 0.06
          plants.push({ position: [x, y, z], distanceMeters, side, scale,
            heightScale: 0.72 + random() * 0.6, yaw: random() * Math.PI * 2, tint: tints[Math.floor(random() * tints.length)] })
        }
        distanceMeters += (row === 0 ? 0.85 : 1.1) + random() * 0.55
      }
    }
  }
  return plants
}
