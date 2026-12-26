import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance, ROAD_SURFACE_Y_OFFSET_METERS, WORLD_CONFIG } from './constants'
import { getRoadCorridorNormal } from './roadGeometry'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { OBSERVED_DRAINAGE_CHANNEL } from './roadFixtures'
import { getEstimatedHillsideRise, hasHillsideBankAt } from './terrainHillside'
import { TUNNEL, type RoadPoint } from './route'
import { finishIncrementalBuild } from './incrementalBuild'

export const DRAINAGE_END_TAPER_METERS = 1
const SHOULDER_MAX_SPAN_METERS = 1
const SHOULDER_MAX_AXIS_ERROR_METERS = 0.001

// 舗装端の直下に路肩を接続し、外側の地形へつなぐ。
const SHOULDER_EDGE_DROP_METERS = 0.005
const getShoulderEdgeHeight = (point: RoadPoint, side: number) => {
  const edge = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
  return point.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(edge * side, point.distanceMeters) - SHOULDER_EDGE_DROP_METERS
}

export const getDrainageProfile = (distance: number, edgeHeight: number, outerHeight: number) => {
  const channel = OBSERVED_DRAINAGE_CHANNEL
  const edge = getRoadSurfaceWidthAtDistance(distance) / 2
  const outerOffset = edge + WORLD_CONFIG.terrainRoadCutMargin
  const channelInner = edge + 0.02
  const channelOuter = channelInner + channel.widthMeters
  const taper = Math.max(0, Math.min(1,
    (distance - channel.fromDistanceMeters) / DRAINAGE_END_TAPER_METERS,
    (channel.toDistanceMeters - distance) / DRAINAGE_END_TAPER_METERS,
  ))
  const surfaceHeight = (offset: number) => edgeHeight
    + (outerHeight - edgeHeight) * (offset - edge) / (outerOffset - edge)
  const bevel = Math.min(0.04, channel.widthMeters / 4)
  return [
    { offset: channelInner, height: surfaceHeight(channelInner) },
    { offset: channelInner + bevel, height: surfaceHeight(channelInner + bevel) - channel.depthMeters * taper },
    { offset: channelOuter - bevel, height: surfaceHeight(channelOuter - bevel) - channel.depthMeters * taper },
    { offset: channelOuter, height: surfaceHeight(channelOuter) },
  ]
}

// 路肩メッシュと同じ断面を補間し、植生の根を地表へ合わせる。
export const getShoulderSurfaceHeight = (point: RoadPoint, side: number, offset: number, outerHeight: number) => {
  const edge = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
  const innerOffset = edge - 0.15, outerOffset = edge + WORLD_CONFIG.terrainRoadCutMargin
  const innerHeight = point.y - 0.01 + getRoadCrossfallHeight(innerOffset * side, point.distanceMeters)
  const edgeHeight = getShoulderEdgeHeight(point, side)
  if (offset <= edge) return innerHeight + (edgeHeight - innerHeight) * (offset - innerOffset) / (edge - innerOffset)
  const base = (at: number, outerBase: number) => edgeHeight
    + (outerBase - edgeHeight) * (at - edge) / (outerOffset - edge)
  const channel = OBSERVED_DRAINAGE_CHANNEL
  if (!hasHillsideBankAt(point.distanceMeters, side) && side === channel.side
    && point.distanceMeters >= channel.fromDistanceMeters && point.distanceMeters < channel.toDistanceMeters) {
    const profile = [
      { offset: edge, height: edgeHeight },
      ...getDrainageProfile(point.distanceMeters, edgeHeight, outerHeight),
      { offset: outerOffset, height: outerHeight },
    ]
    for (let i = 1; i < profile.length; i += 1) {
      const a = profile[i - 1], b = profile[i]
      if (offset <= b.offset) return a.height + (b.height - a.height) * (offset - a.offset) / (b.offset - a.offset)
    }
    return outerHeight
  }
  if (!hasHillsideBankAt(point.distanceMeters, side)) return base(offset, outerHeight)
  const outerRise = getEstimatedHillsideRise(point.distanceMeters, outerOffset * side, edge)
  const outerBase = outerHeight - outerRise
  const profile = [
    [edge, edgeHeight],
    ...[edge + 0.6, edge + 1.4].map((at) => [
      at, base(at, outerBase) + getEstimatedHillsideRise(point.distanceMeters, at * side, edge),
    ]),
    [outerOffset, outerHeight],
  ]
  for (let i = 1; i < profile.length; i += 1) {
    const [a, ay] = profile[i - 1], [b, by] = profile[i]
    if (offset <= b) return ay + (by - ay) * (offset - a) / (b - a)
  }
  return outerHeight
}

export function* appendTerrainShoulderSteps(
  points: readonly RoadPoint[],
  side: number,
  getOuterHeight: (x: number, z: number) => number,
  vertices: number[],
  terrainIndices: number[],
  channelIndices: number[],
  channelUvs: Map<number, [number, number]>,
): Generator<void, number[], undefined> {
  const firstIndex = vertices.length / 3
  // 各断面の内端・舗装端・地形端を先に求め、誤差内で描画断面を間引く。
  const rows = new Float64Array(points.length * 9)
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index]
    const normal = getRoadCorridorNormal(points, index)
    const edge = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
    const innerOffset = edge - 0.15
    const outerOffset = edge + WORLD_CONFIG.terrainRoadCutMargin
    const outerX = point.x + normal.x * outerOffset * side
    const outerZ = point.z + normal.z * outerOffset * side
    const outerHeight = getOuterHeight(outerX, outerZ) + 0.01
    rows.set([
      point.x + normal.x * innerOffset * side, point.y - 0.01 + getRoadCrossfallHeight(innerOffset * side, point.distanceMeters), point.z + normal.z * innerOffset * side,
      point.x + normal.x * edge * side, getShoulderEdgeHeight(point, side), point.z + normal.z * edge * side,
      outerX, outerHeight, outerZ,
    ], index * 9)
    if ((index + 1) % 128 === 0) yield
  }
  const samples = [0]
  const appendSamples = function* (start: number, end: number): Generator<void, void, undefined> {
    if (end <= start) return
    const span = points[end].distanceMeters - points[start].distanceMeters
    let worst = SHOULDER_MAX_AXIS_ERROR_METERS, split = -1
    for (let i = start + 1; i < end; i++) {
      const t = (points[i].distanceMeters - points[start].distanceMeters) / span
      for (let axis = 0; axis < 9; axis++) {
        const error = Math.abs(rows[i * 9 + axis] - (rows[start * 9 + axis] * (1 - t) + rows[end * 9 + axis] * t))
        if (error > worst) { worst = error; split = i }
      }
      if ((i - start) % 256 === 255) yield
    }
    if (split >= 0) { yield* appendSamples(start, split); yield* appendSamples(split, end) }
    else samples.push(end)
  }
  const hasDetail = (i: number) => {
    const distance = points[i].distanceMeters, channel = OBSERVED_DRAINAGE_CHANNEL
    return hasHillsideBankAt(distance, side)
      || Math.abs(distance - TUNNEL.fromMeters) < 0.11 || Math.abs(distance - TUNNEL.toMeters) < 0.11
      || (side === channel.side && distance >= channel.fromDistanceMeters && distance <= channel.toDistanceMeters)
  }
  let start = 0
  for (let i = 1; i < points.length; i++) {
    if (hasDetail(i) || hasDetail(i - 1)) {
      if (start < i - 1) yield* appendSamples(start, i - 1)
      start = i - 1
      yield* appendSamples(start, i); start = i
    } else if (points[i].distanceMeters - points[start].distanceMeters > SHOULDER_MAX_SPAN_METERS) {
      if (i - 1 === start) { yield* appendSamples(start, i); start = i }
      else { yield* appendSamples(start, i - 1); start = i - 1 }
    }
    if (i % 512 === 0) yield
  }
  if (start < points.length - 1) yield* appendSamples(start, points.length - 1)
  for (let sample = 0; sample < samples.length; sample += 1) {
    const index = samples[sample]
    vertices.push(...rows.subarray(index * 9, index * 9 + 9))
    if ((sample + 1) % 512 === 0) yield
  }
  const outerHeightAt = (index: number) => rows[index * 9 + 7]

  const channelRows = new Map<number, number>()
  const getChannelRow = (index: number) => {
    const cached = channelRows.get(index)
    if (cached !== undefined) return cached
    const point = points[index]
    const normal = getRoadCorridorNormal(points, index)
    const row = vertices.length / 3
    const profile = getDrainageProfile(point.distanceMeters, getShoulderEdgeHeight(point, side), outerHeightAt(index))
    profile.forEach((entry, profileIndex) => {
      vertices.push(point.x + normal.x * entry.offset * side, entry.height, point.z + normal.z * entry.offset * side)
      channelUvs.set(row + profileIndex, [
        (entry.offset - profile[0].offset) / OBSERVED_DRAINAGE_CHANNEL.widthMeters,
        (point.distanceMeters - OBSERVED_DRAINAGE_CHANNEL.fromDistanceMeters) / 2,
      ])
    })
    channelRows.set(index, row)
    return row
  }

  const bankRows = new Map<number, number>()
  const getBankRow = (index: number) => {
    const cached = bankRows.get(index)
    if (cached !== undefined) return cached
    const point = points[index]
    const normal = getRoadCorridorNormal(points, index)
    const edge = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
    const outerOffset = edge + WORLD_CONFIG.terrainRoadCutMargin
    const outerRise = getEstimatedHillsideRise(point.distanceMeters, outerOffset * side, edge)
    const edgeHeight = getShoulderEdgeHeight(point, side)
    const outerBase = outerHeightAt(index) - outerRise
    const row = vertices.length / 3
    for (const offset of [edge + 0.6, edge + 1.4]) {
      const base = edgeHeight + (outerBase - edgeHeight) * (offset - edge) / (outerOffset - edge)
      const rise = getEstimatedHillsideRise(point.distanceMeters, offset * side, edge)
      vertices.push(point.x + normal.x * offset * side, base + rise, point.z + normal.z * offset * side)
    }
    bankRows.set(index, row)
    return row
  }

  const appendStrip = (target: number[], inner: number, outer: number, nextInner: number, nextOuter: number) => {
    if (side > 0) target.push(inner, outer, nextInner, outer, nextOuter, nextInner)
    else target.push(inner, nextInner, outer, outer, nextInner, nextOuter)
  }

  for (let sample = 0; sample < samples.length - 1; sample += 1) {
    if (sample > 0 && sample % 128 === 0) yield
    const index = samples[sample], nextIndex = samples[sample + 1]
    const inner = firstIndex + sample * 3
    const edge = inner + 1, outer = inner + 2
    const nextInner = inner + 3, nextEdge = inner + 4, nextOuter = inner + 5
    const midpoint = (points[index].distanceMeters + points[nextIndex].distanceMeters) / 2
    // 隧道内は専用のコンクリート路肩を使う。
    if (midpoint > TUNNEL.fromMeters && midpoint < TUNNEL.toMeters) continue
    appendStrip(terrainIndices, inner, edge, nextInner, nextEdge)
    if (hasHillsideBankAt(midpoint, side)) {
      const row = getBankRow(index)
      const nextRow = getBankRow(nextIndex)
      appendStrip(terrainIndices, edge, row, nextEdge, nextRow)
      appendStrip(terrainIndices, row, row + 1, nextRow, nextRow + 1)
      appendStrip(terrainIndices, row + 1, outer, nextRow + 1, nextOuter)
      continue
    }
    const channel = OBSERVED_DRAINAGE_CHANNEL
    if (side !== channel.side || midpoint < channel.fromDistanceMeters || midpoint >= channel.toDistanceMeters) {
      appendStrip(terrainIndices, edge, outer, nextEdge, nextOuter)
      continue
    }
    const row = getChannelRow(index)
    const nextRow = getChannelRow(nextIndex)
    appendStrip(terrainIndices, edge, row, nextEdge, nextRow)
    for (let edge = 0; edge < 3; edge += 1) {
      appendStrip(channelIndices, row + edge, row + edge + 1, nextRow + edge, nextRow + edge + 1)
    }
    appendStrip(terrainIndices, row + 3, outer, nextRow + 3, nextOuter)
  }
  return samples
}

export const appendTerrainShoulder = (
  points: readonly RoadPoint[],
  side: number,
  getOuterHeight: (x: number, z: number) => number,
  vertices: number[],
  terrainIndices: number[],
  channelIndices: number[],
  channelUvs: Map<number, [number, number]>,
) => finishIncrementalBuild(appendTerrainShoulderSteps(
  points, side, getOuterHeight, vertices, terrainIndices, channelIndices, channelUvs,
))

// 側溝だけを小さなUV付きメッシュへ詰め直し、地形と同じ位置のまま描画する。
export const createDrainageGeometry = (
  vertices: number[],
  indices: number[],
  uvs: ReadonlyMap<number, [number, number]>,
) => {
  const positions: number[] = []
  const textureCoordinates: number[] = []
  const remappedIndices: number[] = []
  const remap = new Map<number, number>()
  for (const index of indices) {
    let target = remap.get(index)
    if (target === undefined) {
      const uv = uvs.get(index)
      if (!uv) throw new Error('側溝のUVがありません')
      target = positions.length / 3
      remap.set(index, target)
      positions.push(...vertices.slice(index * 3, index * 3 + 3))
      textureCoordinates.push(...uv)
    }
    remappedIndices.push(target)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(textureCoordinates, 2))
  geometry.setIndex(remappedIndices)
  geometry.computeVertexNormals()
  return geometry
}
