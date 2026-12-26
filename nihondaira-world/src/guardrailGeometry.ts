import { Box3, BufferAttribute, BufferGeometry, Float32BufferAttribute, Sphere, Vector3 } from 'three'
import { RENDER_CELL_SIZE_METERS } from './spatialGeometry'
import { getRoadSurfaceWidthAtDistance, WORLD_CONFIG } from './constants'
import { getRoadCorridorNormal } from './roadGeometry'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import { getShoulderSurfaceHeight } from './terrainShoulder'
import { getTerrainShoulderSurfaceHeight } from './terrainShoulderSurface'
import { getRouteSegmentIndex } from './routeSpatialIndex'
import type { RoadPoint, RouteWorldPoint } from './route'
import { GUARDRAIL_SURFACE_PERIOD_METERS } from './guardrailSurface'
import { getGuardrailOffsetFromCenterline, GUARDRAIL_BEAM_PROFILE, GUARDRAIL_BEAM_SAMPLE_SPACING_METERS, GUARDRAIL_GEOMETRY, GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, hasGuardrailAt, hasVirtualGuardrailAt, isWeatheredGuardrailAt, OBSERVED_GUARDRAIL_GAPS, OBSERVED_LOW_RETAINING_WALLS, OBSERVED_WEATHERED_GUARDRAIL, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS } from './roadFixtures'
import { copyFloat32Steps, copyUint32Steps, finishIncrementalBuild, runIncrementalBuild, type IncrementalSteps } from './incrementalBuild'

// 低い擁壁の背面を通り、両端の手前から通常の柵位置へ滑らかにつなぐ。
export const getPhysicalGuardrailClearance = (station: number, side: number) => {
  let clearance: number = GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
  const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u) }
  for (const wall of OBSERVED_LOW_RETAINING_WALLS) {
    if (wall.side !== side || ('replacesGuardrail' in wall && wall.replacesGuardrail)) continue
    const blend = smooth(Math.min(station - wall.fromDistanceMeters + 4, wall.toDistanceMeters + 4 - station) / 4)
    const behindWall = wall.centerOffsetFromRoadEdgeMeters + 0.22 + 0.10
    clearance = Math.max(clearance, GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
      + (behindWall - GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS) * blend)
  }
  return clearance
}

const railGroundRoutes = new WeakMap<readonly RoadPoint[], ReturnType<typeof getRouteSegmentIndex>>()
const railGroundHeights = new WeakMap<readonly RoadPoint[], Map<string, Float64Array>>()
const getRailRouteIndex = (points: readonly RoadPoint[]) => {
  let index = railGroundRoutes.get(points)
  if (!index) { index = getRouteSegmentIndex(points); railGroundRoutes.set(points, index) }
  return index
}

// 路肩断面と同じ高さを使い、片勾配や擁壁脇でも梁の地上高を保つ。
const getGuardrailGroundHeight = (points: readonly RoadPoint[], pointIndex: number, side: number, clearance: number) => {
  // 全断面の高さを調べるため、通常位置と仮想位置を固定長配列で共有する。
  const physical = clearance === getPhysicalGuardrailClearance(points[pointIndex].distanceMeters, side)
  const virtual = clearance === VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
  let heights: Float64Array | undefined
  if (physical || virtual) {
    let cache = railGroundHeights.get(points)
    if (!cache) { cache = new Map(); railGroundHeights.set(points, cache) }
    const key = `${side}:${physical ? 'physical' : 'virtual'}`
    heights = cache.get(key)
    if (!heights) { heights = new Float64Array(points.length).fill(NaN); cache.set(key, heights) }
    if (Number.isFinite(heights[pointIndex])) return heights[pointIndex]
  }
  const index = getRailRouteIndex(points)
  const point = points[pointIndex], normal = getRoadCorridorNormal(points, pointIndex)
  const half = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
  const x = point.x + normal.x * (half + clearance) * side
  const z = point.z + normal.z * (half + clearance) * side
  // 描画と同じ路肩三角形を優先する。
  const surface = getTerrainShoulderSurfaceHeight(x, z, points, index)
  if (surface !== null) { if (heights) heights[pointIndex] = surface; return surface }
  const outer = (half + WORLD_CONFIG.terrainRoadCutMargin) * side
  const outerHeight = getTerrainHeight(point.x + normal.x * outer, point.z + normal.z * outer, points, index).height + 0.01
  const height = getShoulderSurfaceHeight(point, side, half + clearance, outerHeight)
  if (heights) heights[pointIndex] = height
  return height
}

const getTurnAngle = (points: readonly RouteWorldPoint[], index: number) => {
  if (index === 0 || index === points.length - 1) return 0
  const previous = points[index - 1]
  const point = points[index]
  const next = points[index + 1]
  const incomingLength = Math.hypot(point.x - previous.x, point.z - previous.z) || 1
  const outgoingLength = Math.hypot(next.x - point.x, next.z - point.z) || 1
  const dot = ((point.x - previous.x) * (next.x - point.x) + (point.z - previous.z) * (next.z - point.z)) / (incomingLength * outgoingLength)
  return Math.acos(Math.min(1, Math.max(-1, dot)))
}

// 薄板の上下面は側面と頂点を分け、折り曲げた縁の法線を独立させる。
const ringStride = GUARDRAIL_BEAM_PROFILE.length * 2 + 4
const reverseTriangles = (entries: number[], start: number) => {
  for (let i = start; i < entries.length; i += 3) {
    const b = entries[i + 1]; entries[i + 1] = entries[i + 2]; entries[i + 2] = b
  }
}

export const getGuardrailSampleIndices = (
  points: readonly RoadPoint[],
  side: number,
  sampleSpacingMeters: number,
  barrierAt = hasGuardrailAt,
) => {
  const boundaries = new Set<number>(OBSERVED_GUARDRAIL_GAPS.filter(gap => gap.sides.some(s => s === side))
    .flatMap(gap => [gap.fromDistanceMeters, gap.toDistanceMeters]))
  const anchors = points.flatMap((point, index) => {
    const isEndpoint = index === 0 || index === points.length - 1
    const samplePosition = (point.distanceMeters - points[0].distanceMeters) / sampleSpacingMeters
    const isBeamSampleStation = Math.abs(samplePosition - Math.round(samplePosition)) < 1e-7
    const isSharpTurn = getTurnAngle(points, index) >= 0.08
    const guardrailBefore = barrierAt(point.distanceMeters - 0.5, side)
    const guardrailAfter = barrierAt(point.distanceMeters + 0.5, side)
    // 風化区間の端は既知の駅程で切り、周囲の0.1m点を重複して採用しない。
    const weatheredBoundary = side === OBSERVED_WEATHERED_GUARDRAIL.side
      ? [OBSERVED_WEATHERED_GUARDRAIL.fromDistanceMeters, OBSERVED_WEATHERED_GUARDRAIL.toDistanceMeters]
        .find(d => Math.abs(point.distanceMeters - d) <= 0.5)
      : undefined
    const transition = weatheredBoundary === undefined ? guardrailBefore !== guardrailAfter
      : Math.abs(point.distanceMeters - weatheredBoundary) < 1e-7
    return isEndpoint || isBeamSampleStation || isSharpTurn || transition || boundaries.has(point.distanceMeters) ? [index] : []
  })
  const selected = [anchors[0]]
  const append = (a: number, b: number) => {
    const station = (points[a].distanceMeters + points[b].distanceMeters) / 2
    if (b - a < 2 || !barrierAt(station, side)) { selected.push(b); return }
    const clearance = hasVirtualGuardrailAt(station, side)
      ? VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS : GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
    const edge = (i: number) => {
      const p = points[i], n = getRoadCorridorNormal(points, i)
      const actualClearance = clearance === GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
        ? getPhysicalGuardrailClearance(p.distanceMeters, side) : clearance
      const offset = (getRoadSurfaceWidthAtDistance(p.distanceMeters) / 2 + actualClearance) * side
      return { x: p.x + n.x * offset, z: p.z + n.z * offset }
    }
    const start = edge(a), end = edge(b), dx = end.x - start.x, dz = end.z - start.z
    const startY = getGuardrailCenter(points, a, side, clearance).y
    const endY = getGuardrailCenter(points, b, side, clearance).y
    let worst = 1, split = -1
    for (let i = a + 1; i < b; i++) {
      const p = edge(i), t = Math.max(0, Math.min(1,
        ((p.x - start.x) * dx + (p.z - start.z) * dz) / (dx * dx + dz * dz || 1)))
      const horizontal = Math.hypot(p.x - start.x - dx * t, p.z - start.z - dz * t)
      const vertical = Math.abs(getGuardrailCenter(points, i, side, clearance).y - (startY + (endY - startY) * t))
      // 曲線の平面誤差と地表に沿う梁の高さ誤差を別々に制限する。
      const error = Math.max(horizontal / 0.025, vertical / 0.005)
      if (error > worst) { worst = error; split = i }
    }
    if (split < 0) selected.push(b)
    else if (sampleSpacingMeters > GUARDRAIL_BEAM_SAMPLE_SPACING_METERS) {
      // 衝突用は誤差内に収まる最長の区間を順に選ぶ。
      const fits = (from: number, to: number) => {
        const p = edge(from), q = edge(to), vx = q.x - p.x, vz = q.z - p.z
        const ya = getGuardrailCenter(points, from, side, clearance).y
        const yb = getGuardrailCenter(points, to, side, clearance).y
        for (let i = from + 1; i < to; i++) {
          const r = edge(i), t = Math.max(0, Math.min(1,
            ((r.x - p.x) * vx + (r.z - p.z) * vz) / (vx * vx + vz * vz || 1)))
          if (Math.hypot(r.x - p.x - vx * t, r.z - p.z - vz * t) > 0.025
            || Math.abs(getGuardrailCenter(points, i, side, clearance).y - (ya + (yb - ya) * t)) > 0.005) return false
        }
        return true
      }
      let from = a
      while (from < b) {
        let to = b
        while (to > from + 1 && !fits(from, to)) to--
        selected.push(to)
        from = to
      }
    }
    else { append(a, split); append(split, b) }
  }
  for (let i = 1; i < anchors.length; i++) append(anchors[i - 1], anchors[i])
  if (sampleSpacingMeters > GUARDRAIL_BEAM_SAMPLE_SPACING_METERS) {
    // 隣接区間を統合できる場合は、全断面の誤差を確認して衝突面を減らす。
    const compact: number[] = []
    for (const index of selected) {
      compact.push(index)
      while (compact.length >= 3) {
        const [a, middle, b] = compact.slice(-3)
        const sa = points[a].distanceMeters, sm = points[middle].distanceMeters, sb = points[b].distanceMeters
        if (boundaries.has(sm)) break
        const virtual = hasVirtualGuardrailAt((sa + sm) / 2, side)
        if (sb - sa > sampleSpacingMeters + 1e-7 || !barrierAt((sa + sm) / 2, side)
          || !barrierAt((sm + sb) / 2, side) || virtual !== hasVirtualGuardrailAt((sm + sb) / 2, side)) break
        const clearance = virtual ? VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS : GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
        const p = getGuardrailCenter(points, a, side, clearance), q = getGuardrailCenter(points, b, side, clearance)
        const dx = q.x - p.x, dz = q.z - p.z
        let fits = true
        for (let i = a + 1; i < b; i++) {
          const r = getGuardrailCenter(points, i, side, clearance)
          const t = Math.max(0, Math.min(1, ((r.x - p.x) * dx + (r.z - p.z) * dz) / (dx * dx + dz * dz || 1)))
          if (Math.hypot(r.x - p.x - dx * t, r.z - p.z - dz * t) > 0.025
            || Math.abs(r.y - (p.y + (q.y - p.y) * t)) > 0.005) { fits = false; break }
        }
        if (!fits) break
        compact.splice(compact.length - 2, 1)
      }
    }
    return compact
  }
  return selected
}

export const getGuardrailCenter = (
  points: readonly RoadPoint[],
  pointIndex: number,
  side: number,
  roadEdgeClearanceMeters = GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS,
) => {
  const point = points[pointIndex]
  const miter = getRoadCorridorNormal(points, pointIndex)
  const clearance = roadEdgeClearanceMeters === GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
    ? getPhysicalGuardrailClearance(point.distanceMeters, side) : roadEdgeClearanceMeters
  const offset = getGuardrailOffsetFromCenterline(getRoadSurfaceWidthAtDistance(point.distanceMeters), clearance)
  return {
    x: point.x + miter.x * offset * side,
    y: getGuardrailGroundHeight(points, pointIndex, side, clearance) + GUARDRAIL_GEOMETRY.beamCenterHeightMeters,
    z: point.z + miter.z * offset * side,
  }
}

// 支柱は梁の背面に置き、間の金具と路面側のボルトを同じ断面に合わせる。
export const getGuardrailPostAssembly = (points: readonly RoadPoint[], pointIndex: number, side: number) => {
  const center = getGuardrailCenter(points, pointIndex, side)
  const miter = getRoadCorridorNormal(points, pointIndex)
  const length = Math.hypot(miter.x, miter.z) || 1
  const nx = miter.x / length * side, nz = miter.z / length * side
  const yaw = Math.atan2(-nz, nx)
  const at = (offset: number, y: number): { position: [number, number, number]; yaw: number } => ({
    position: [center.x + nx * offset, y, center.z + nz * offset], yaw,
  })
  const { postHeightMeters, postEmbedMeters, postSetbackMeters, spacerDepthMeters, boltDepthMeters } = GUARDRAIL_GEOMETRY
  const post = at(postSetbackMeters, 0)
  const [x, , z] = post.position
  const index = getRailRouteIndex(points)
  const ground = getTerrainPlacementHeight(x, z, points, index, getTerrainHeight(x, z, points, index))
  const bottom = ground - postEmbedMeters
  const top = center.y + GUARDRAIL_GEOMETRY.beamHeightMeters / 2 + 0.015
  const before = getGuardrailCenter(points, Math.max(0, pointIndex - 2), side)
  const after = getGuardrailCenter(points, Math.min(points.length - 1, pointIndex + 2), side)
  const localRun = (after.x - before.x) * Math.sin(yaw) + (after.z - before.z) * Math.cos(yaw)
  const lapPitch = Math.abs(localRun) > 1e-6 ? -Math.atan((after.y - before.y) / localRun) : 0
  post.position[1] = (top + bottom) / 2
  // 共有の円柱を縦方向だけ伸縮し、支柱位置の地表へ埋め込む。
  const scale: [number, number, number] = [1, (top - bottom) / (postHeightMeters + postEmbedMeters), 1]
  return {
    post: { ...post, scale },
    spacer: at(spacerDepthMeters / 2, center.y),
    bolt: at(-boltDepthMeters / 2, center.y),
    lap: { ...at(0, center.y), pitch: lapPitch },
  }
}

export const GUARDRAIL_LAP_LENGTH_METERS = 0.32

// 梁の表側に重なる薄板。局所座標の+Xは道路から離れる向き。
export const createGuardrailLapGeometry = (weathered = false) => {
  const positions: number[] = []
  const uvs: number[] = []
  const surfaceNormals: (number | null)[] = []
  const half = GUARDRAIL_LAP_LENGTH_METERS / 2
  const thickness = GUARDRAIL_GEOMETRY.beamThicknessMeters
  const point = (index: number, z: number, back: boolean): [number, number, number] => {
    const profile = GUARDRAIL_BEAM_PROFILE[index]
    return [-profile.depthMeters - 2 * thickness + (back ? thickness : 0), profile.heightMeters, z]
  }
  const quad = (face: 'front' | 'back' | 'edge', ...points: [number, number, number][]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z] = points[i]
      positions.push(x, y, z)
      const period = weathered ? 8 : GUARDRAIL_SURFACE_PERIOD_METERS
      // 梁と同じ縦方向の座標を使い、重なりに亜鉛と斑点の模様を載せる。
      uvs.push((z + (face === 'edge' ? x : 0)) / period + (weathered ? 0.5 : 0),
        y / GUARDRAIL_GEOMETRY.beamHeightMeters + 0.5)
      surfaceNormals.push(face === 'edge' ? null : face === 'front' ? -1 : 1)
    }
  }
  for (let i = 0; i < GUARDRAIL_BEAM_PROFILE.length - 1; i++) {
    quad('front', point(i, -half, false), point(i, half, false), point(i + 1, half, false), point(i + 1, -half, false))
    quad('back', point(i, half, true), point(i, -half, true), point(i + 1, -half, true), point(i + 1, half, true))
    quad('edge', point(i, -half, true), point(i, -half, false), point(i + 1, -half, false), point(i + 1, -half, true))
    quad('edge', point(i, half, false), point(i, half, true), point(i + 1, half, true), point(i + 1, half, false))
  }
  const top = GUARDRAIL_BEAM_PROFILE.length - 1
  quad('edge', point(0, -half, true), point(0, half, true), point(0, half, false), point(0, -half, false))
  quad('edge', point(top, -half, false), point(top, half, false), point(top, half, true), point(top, -half, true))
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  const normals = geometry.getAttribute('normal')
  for (let i = 0; i < surfaceNormals.length; i++) {
    const direction = surfaceNormals[i]
    if (direction === null) continue
    const h = positions[i * 3 + 1] / GUARDRAIL_GEOMETRY.beamHeightMeters + 0.5
    const slope = GUARDRAIL_GEOMETRY.beamCorrugationDepthMeters * 2 * Math.PI
      / GUARDRAIL_GEOMETRY.beamHeightMeters * Math.sin(4 * Math.PI * h)
    const length = Math.hypot(1, slope)
    normals.setXYZ(i, direction / length, direction * slope / length, 0)
  }
  return geometry
}

export const createWeatheredGuardrailLapGeometry = () => createGuardrailLapGeometry(true)

export const GUARDRAIL_LOD_DISTANCE_METERS = 120

export type GuardrailGeometry = {
  standard: BufferGeometry
  weathered: BufferGeometry
  cells: Array<{ key: string; geometry: BufferGeometry; distant: BufferGeometry }>
}

function* computeGuardrailNormalsSteps(vertices: ArrayLike<number>, ...indexSets: readonly (readonly number[])[]): IncrementalSteps<Float32Array> {
  const normals = new Float32Array(vertices.length)
  const point = (index: number, axis: number) => vertices[index * 3 + axis]
  let triangleCount = 0
  for (const indices of indexSets) {
    for (let offset = 0; offset < indices.length; offset += 3) {
      const a = indices[offset], b = indices[offset + 1], c = indices[offset + 2]
      const cbx = point(c, 0) - point(b, 0), cby = point(c, 1) - point(b, 1), cbz = point(c, 2) - point(b, 2)
      const abx = point(a, 0) - point(b, 0), aby = point(a, 1) - point(b, 1), abz = point(a, 2) - point(b, 2)
      const nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx
      for (let vertex = 0; vertex < 3; vertex += 1) {
        const normal = indices[offset + vertex] * 3
        normals[normal] += nx; normals[normal + 1] += ny; normals[normal + 2] += nz
      }
      if ((++triangleCount) % 4096 === 0) yield
    }
  }
  for (let index = 0; index < normals.length; index += 3) {
    const length = Math.hypot(normals[index], normals[index + 1], normals[index + 2]) || 1
    normals[index] /= length; normals[index + 1] /= length; normals[index + 2] /= length
    if ((index / 3 + 1) % 8192 === 0) yield
  }
  return normals
}

export function* createGuardrailGeometrySteps(points: readonly RoadPoint[], buildLodCells = false): IncrementalSteps<GuardrailGeometry> {
  const vertices: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const weatheredIndices: number[] = []
  const weatheredUvs = new Map<number, [number, number]>()
  const cellIndices = new Map<string, { near: number[]; far: number[] }>()

  for (const side of [-1, 1]) {
    const sampleIndices = getGuardrailSampleIndices(points, side, GUARDRAIL_BEAM_SAMPLE_SPACING_METERS)
    const sideStart = vertices.length / 3
    for (let sampleIndex = 0; sampleIndex < sampleIndices.length; sampleIndex += 1) {
      const pointIndex = sampleIndices[sampleIndex]
      const point = points[pointIndex]
      const ringStart = vertices.length / 3
      const miter = getRoadCorridorNormal(points, pointIndex)
      const normalLength = Math.hypot(miter.x, miter.z) || 1
      const normalX = miter.x / normalLength
      const normalZ = miter.z / normalLength
      const center = getGuardrailCenter(points, pointIndex, side)
      GUARDRAIL_BEAM_PROFILE.forEach((profilePoint) => {
        const u = (point.distanceMeters + (side > 0 ? 16 : 0)) / GUARDRAIL_SURFACE_PERIOD_METERS
        const v = profilePoint.heightMeters / GUARDRAIL_GEOMETRY.beamHeightMeters + 0.5
        uvs.push(u, v, u, v)
        const lateralOffset = profilePoint.depthMeters * side
        const frontX = center.x - normalX * lateralOffset
        const frontZ = center.z - normalZ * lateralOffset
        if (isWeatheredGuardrailAt(point.distanceMeters, side)
          || (side === OBSERVED_WEATHERED_GUARDRAIL.side && point.distanceMeters === OBSERVED_WEATHERED_GUARDRAIL.toDistanceMeters)) {
          const vertexIndex = vertices.length / 3
          const uv: [number, number] = [
            (point.distanceMeters - OBSERVED_WEATHERED_GUARDRAIL.fromDistanceMeters) / 8,
            profilePoint.heightMeters / GUARDRAIL_GEOMETRY.beamHeightMeters + 0.5,
          ]
          weatheredUvs.set(vertexIndex, uv)
          weatheredUvs.set(vertexIndex + 1, uv)
        }
        vertices.push(
          frontX,
          center.y + profilePoint.heightMeters,
          frontZ,
          frontX + normalX * side * GUARDRAIL_GEOMETRY.beamThicknessMeters,
          center.y + profilePoint.heightMeters,
          frontZ + normalZ * side * GUARDRAIL_GEOMETRY.beamThicknessMeters,
        )
      })
      for (const original of [ringStart, ringStart + 1,
        ringStart + (GUARDRAIL_BEAM_PROFILE.length - 1) * 2,
        ringStart + (GUARDRAIL_BEAM_PROFILE.length - 1) * 2 + 1]) {
        const duplicate = vertices.length / 3
        vertices.push(...vertices.slice(original * 3, original * 3 + 3))
        uvs.push(...uvs.slice(original * 2, original * 2 + 2))
        const weatheredUv = weatheredUvs.get(original)
        if (weatheredUv) weatheredUvs.set(duplicate, weatheredUv)
      }
      if ((sampleIndex + 1) % 8 === 0) yield
    }

    const segmentEnabled = sampleIndices.slice(0, -1).map((pointIndex, sampleIndex) => {
      const nextPoint = points[sampleIndices[sampleIndex + 1]]
      return hasGuardrailAt((points[pointIndex].distanceMeters + nextPoint.distanceMeters) / 2, side)
    })

    const appendCap = (sampleIndex: number) => {
      const ringStart = sideStart + sampleIndex * ringStride
      const capStart = vertices.length / 3
      // 波形の薄板に沿って端面を帯状に閉じ、側面と端面の法線を分ける。
      const isStart = sampleIndex === 0 || !segmentEnabled[sampleIndex - 1]
      for (let profileIndex = 0; profileIndex < GUARDRAIL_BEAM_PROFILE.length; profileIndex++) {
        const v = (ringStart + profileIndex * 2) * 3
        vertices.push(...vertices.slice(v, v + 6))
        const uv = (ringStart + profileIndex * 2) * 2
        uvs.push(...uvs.slice(uv, uv + 4))
      }
      for (let profileIndex = 0; profileIndex < GUARDRAIL_BEAM_PROFILE.length - 1; profileIndex++) {
        const a = capStart + profileIndex * 2, b = a + 2
        if ((side > 0) === isStart) indices.push(a, a + 1, b + 1, a, b + 1, b)
        else indices.push(a, b + 1, a + 1, a, b, b + 1)
      }
    }

    for (let sampleIndex = 0; sampleIndex < segmentEnabled.length; sampleIndex += 1) {
      const enabled = segmentEnabled[sampleIndex]
      if (!enabled) continue
      const startPoint = points[sampleIndices[sampleIndex]], endPoint = points[sampleIndices[sampleIndex + 1]]
      const midpoint = (startPoint.distanceMeters + endPoint.distanceMeters) / 2
      const weathered = isWeatheredGuardrailAt(midpoint, side)
      const segmentIndices = weathered ? weatheredIndices : indices
      const nearStart = indices.length
      const current = sideStart + sampleIndex * ringStride
      const next = current + ringStride
      const segmentStart = segmentIndices.length
      for (let profileIndex = 0; profileIndex < GUARDRAIL_BEAM_PROFILE.length - 1; profileIndex += 1) {
        const currentFront = current + profileIndex * 2
        const currentBack = currentFront + 1
        const nextFront = next + profileIndex * 2
        const nextBack = nextFront + 1
        segmentIndices.push(
          currentFront,
          nextFront,
          nextFront + 2,
          currentFront,
          nextFront + 2,
          currentFront + 2,
          currentBack,
          currentBack + 2,
          nextBack + 2,
          currentBack,
          nextBack + 2,
          nextBack,
        )
      }
      const lastProfileIndex = GUARDRAIL_BEAM_PROFILE.length - 1
      const currentBottomFront = current + lastProfileIndex * 2 + 2
      const currentBottomBack = currentBottomFront + 1
      const nextBottomFront = next + lastProfileIndex * 2 + 2
      const nextBottomBack = nextBottomFront + 1
      const currentTopFront = currentBottomFront + 2
      const currentTopBack = currentTopFront + 1
      const nextTopFront = nextBottomFront + 2
      const nextTopBack = nextTopFront + 1
      segmentIndices.push(
        currentBottomFront, currentBottomBack, nextBottomBack,
        currentBottomFront, nextBottomBack, nextBottomFront,
        currentTopFront, nextTopFront, nextTopBack,
        currentTopFront, nextTopBack, currentTopBack,
      )
      if (side > 0) reverseTriangles(segmentIndices, segmentStart)
      const capStart = indices.length
      if (sampleIndex === 0 || !segmentEnabled[sampleIndex - 1]) appendCap(sampleIndex)
      if (sampleIndex === segmentEnabled.length - 1 || !segmentEnabled[sampleIndex + 1]) appendCap(sampleIndex + 1)
      if (buildLodCells && indices.length > nearStart) {
        const key = `${Math.floor((startPoint.x + endPoint.x) / 2 / RENDER_CELL_SIZE_METERS)}:${Math.floor((startPoint.z + endPoint.z) / 2 / RENDER_CELL_SIZE_METERS)}`
        let cell = cellIndices.get(key)
        if (!cell) { cell = { near: [], far: [] }; cellIndices.set(key, cell) }
        cell.near.push(...indices.slice(nearStart))
        // 遠景では前面の山と谷を残す。端面と風化区間の材質は維持する。
        if (!weathered) {
          const farStart = cell.far.length
          for (let j = 0; j < lastProfileIndex; j += 2) {
            const a = current + j * 2, b = next + j * 2
            cell.far.push(a, b, b + 4, a, b + 4, a + 4)
          }
          if (side > 0) reverseTriangles(cell.far, farStart)
        }
        cell.far.push(...indices.slice(capStart))
      }
      if ((sampleIndex + 1) % 8 === 0) yield
    }
  }

  // 材質境界をまたぐ法線を維持しつつ、頂点法線もフレーム単位に分けて作る。
  const positionArray = yield* copyFloat32Steps(vertices)
  const normals = yield* computeGuardrailNormalsSteps(positionArray, indices, weatheredIndices)

  // 全線の頂点にUVを持たせず、斑点を付ける短区間だけを別の形状にまとめる。
  const compactPositions: number[] = []
  const compactUvs: number[] = []
  const compactIndices: number[] = []
  const compactIndexByVertex = new Map<number, number>()
  for (let weatheredIndex = 0; weatheredIndex < weatheredIndices.length; weatheredIndex += 1) {
    const vertexIndex = weatheredIndices[weatheredIndex]
    let compactIndex = compactIndexByVertex.get(vertexIndex)
    if (compactIndex === undefined) {
      const uv = weatheredUvs.get(vertexIndex)
      if (!uv) throw new Error('防護柵の材質座標がありません')
      compactIndex = compactPositions.length / 3
      compactIndexByVertex.set(vertexIndex, compactIndex)
      compactPositions.push(...vertices.slice(vertexIndex * 3, vertexIndex * 3 + 3))
      compactUvs.push(...uv)
    }
    compactIndices.push(compactIndex)
    if ((weatheredIndex + 1) % 8192 === 0) yield
  }
  const compactNormals: number[] = []
  let compactNormalCount = 0
  for (const [vertexIndex] of compactIndexByVertex) {
    compactNormals.push(normals[vertexIndex * 3], normals[vertexIndex * 3 + 1], normals[vertexIndex * 3 + 2])
    if ((++compactNormalCount) % 8192 === 0) yield
  }
  const cellBounds = new Map<string, Box3>()
  let boundsIndexCount = 0
  const vertex = new Vector3()
  for (const [key, cell] of cellIndices) {
    const bounds = new Box3()
    for (const index of cell.near) {
      vertex.set(positionArray[index * 3], positionArray[index * 3 + 1], positionArray[index * 3 + 2])
      bounds.expandByPoint(vertex)
      if ((++boundsIndexCount) % 8192 === 0) yield
    }
    cellBounds.set(key, bounds)
  }

  const [uvArray, normalArray, standardIndexArray, weatheredPositionArray, weatheredUvArray,
    weatheredNormalArray, weatheredIndexArray] = [
    yield* copyFloat32Steps(uvs), normals, yield* copyUint32Steps(indices),
    yield* copyFloat32Steps(compactPositions), yield* copyFloat32Steps(compactUvs), yield* copyFloat32Steps(compactNormals),
    yield* copyUint32Steps(compactIndices),
  ]
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positionArray, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvArray, 2))
  geometry.setAttribute('normal', new Float32BufferAttribute(normalArray, 3))
  geometry.setIndex(new BufferAttribute(standardIndexArray, 1))
  const weathered = new BufferGeometry()
  weathered.setAttribute('position', new Float32BufferAttribute(weatheredPositionArray, 3))
  weathered.setAttribute('uv', new Float32BufferAttribute(weatheredUvArray, 2))
  weathered.setAttribute('normal', new Float32BufferAttribute(weatheredNormalArray, 3))
  weathered.setIndex(new BufferAttribute(weatheredIndexArray, 1))
  const cells: GuardrailGeometry['cells'] = []
  for (const [key, cellEntry] of cellIndices) {
    const bounds = cellBounds.get(key) ?? new Box3()
    const makeGeometry = (entries: number[]) => {
      const cell = new BufferGeometry()
      for (const [name, attribute] of Object.entries(geometry.attributes)) cell.setAttribute(name, attribute)
      cell.setIndex(entries)
      cell.boundingBox = bounds
      cell.boundingSphere = bounds.getBoundingSphere(new Sphere())
      return cell
    }
    cells.push({ key, geometry: makeGeometry(cellEntry.near), distant: makeGeometry(cellEntry.far) })
  }
  return { standard: geometry, weathered, cells }
}

export const createGuardrailGeometry = (points: readonly RoadPoint[], buildLodCells = false) =>
  finishIncrementalBuild(createGuardrailGeometrySteps(points, buildLodCells))

export const createGuardrailGeometryInSlices = (points: readonly RoadPoint[], buildLodCells = false,
  options: { maxSliceMs?: number; signal?: AbortSignal } = {}) =>
  runIncrementalBuild(createGuardrailGeometrySteps(points, buildLodCells), options)
