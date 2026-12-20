import { BufferGeometry, Float32BufferAttribute } from 'three'
import { getRoadSurfaceWidthAtDistance, WORLD_CONFIG } from './constants'
import { getRouteNormal } from './roadGeometry'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { OBSERVED_DRAINAGE_CHANNEL } from './roadFixtures'
import { getEstimatedHillsideRise, hasHillsideBankAt } from './terrainHillside'
import type { RoadPoint } from './route'

export const DRAINAGE_END_TAPER_METERS = 1

// 路肩斜面と同じ高さから開渠の底を掘り下げ、両端は斜面へ接続する。
export const getDrainageProfile = (distance: number, innerHeight: number, outerHeight: number) => {
  const channel = OBSERVED_DRAINAGE_CHANNEL
  const edge = getRoadSurfaceWidthAtDistance(distance) / 2
  const innerOffset = edge - 0.15
  const outerOffset = edge + WORLD_CONFIG.terrainRoadCutMargin
  const channelInner = edge + 0.02
  const channelOuter = channelInner + channel.widthMeters
  const taper = Math.max(0, Math.min(1,
    (distance - channel.fromDistanceMeters) / DRAINAGE_END_TAPER_METERS,
    (channel.toDistanceMeters - distance) / DRAINAGE_END_TAPER_METERS,
  ))
  const surfaceHeight = (offset: number) => innerHeight
    + (outerHeight - innerHeight) * (offset - innerOffset) / (outerOffset - innerOffset)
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
  const base = (at: number, outerBase: number) => innerHeight
    + (outerBase - innerHeight) * (at - innerOffset) / (outerOffset - innerOffset)
  if (!hasHillsideBankAt(point.distanceMeters, side)) return base(offset, outerHeight)
  const outerRise = getEstimatedHillsideRise(point.distanceMeters, outerOffset * side, edge)
  const outerBase = outerHeight - outerRise
  const profile = [
    [innerOffset, innerHeight],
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

export const appendTerrainShoulder = (
  points: readonly RoadPoint[],
  side: number,
  getOuterHeight: (x: number, z: number) => number,
  vertices: number[],
  terrainIndices: number[],
  channelIndices: number[],
  channelUvs: Map<number, [number, number]>,
) => {
  const firstIndex = vertices.length / 3
  const outerHeights: number[] = []
  points.forEach((point, index) => {
    const normal = getRouteNormal(points, index)
    const edge = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
    const innerOffset = edge - 0.15
    const outerOffset = edge + WORLD_CONFIG.terrainRoadCutMargin
    const outerX = point.x + normal.x * outerOffset * side
    const outerZ = point.z + normal.z * outerOffset * side
    const outerHeight = getOuterHeight(outerX, outerZ) + 0.01
    outerHeights.push(outerHeight)
    vertices.push(
      point.x + normal.x * innerOffset * side, point.y - 0.01 + getRoadCrossfallHeight(innerOffset * side, point.distanceMeters), point.z + normal.z * innerOffset * side,
      outerX, outerHeight, outerZ,
    )
  })

  const channelRows = new Map<number, number>()
  const getChannelRow = (index: number) => {
    const cached = channelRows.get(index)
    if (cached !== undefined) return cached
    const point = points[index]
    const normal = getRouteNormal(points, index)
    const row = vertices.length / 3
    const innerOffset = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2 - 0.15
    const profile = getDrainageProfile(point.distanceMeters, point.y - 0.01 + getRoadCrossfallHeight(innerOffset * side, point.distanceMeters), outerHeights[index])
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
    const normal = getRouteNormal(points, index)
    const edge = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2
    const outerOffset = edge + WORLD_CONFIG.terrainRoadCutMargin
    const innerOffset = edge - 0.15
    const outerRise = getEstimatedHillsideRise(point.distanceMeters, outerOffset * side, edge)
    const innerHeight = point.y - 0.01 + getRoadCrossfallHeight(innerOffset * side, point.distanceMeters)
    const outerBase = outerHeights[index] - outerRise
    const row = vertices.length / 3
    for (const offset of [edge + 0.6, edge + 1.4]) {
      const base = innerHeight + (outerBase - innerHeight) * (offset - innerOffset) / (outerOffset - innerOffset)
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

  for (let index = 0; index < points.length - 1; index += 1) {
    const inner = firstIndex + index * 2
    const outer = inner + 1
    const nextInner = inner + 2
    const nextOuter = inner + 3
    const midpoint = (points[index].distanceMeters + points[index + 1].distanceMeters) / 2
    if (hasHillsideBankAt(midpoint, side)) {
      const row = getBankRow(index)
      const nextRow = getBankRow(index + 1)
      appendStrip(terrainIndices, inner, row, nextInner, nextRow)
      appendStrip(terrainIndices, row, row + 1, nextRow, nextRow + 1)
      appendStrip(terrainIndices, row + 1, outer, nextRow + 1, nextOuter)
      continue
    }
    const channel = OBSERVED_DRAINAGE_CHANNEL
    if (side !== channel.side || midpoint < channel.fromDistanceMeters || midpoint >= channel.toDistanceMeters) {
      appendStrip(terrainIndices, inner, outer, nextInner, nextOuter)
      continue
    }
    const row = getChannelRow(index)
    const nextRow = getChannelRow(index + 1)
    appendStrip(terrainIndices, inner, row, nextInner, nextRow)
    for (let edge = 0; edge < 3; edge += 1) {
      appendStrip(channelIndices, row + edge, row + edge + 1, nextRow + edge, nextRow + edge + 1)
    }
    appendStrip(terrainIndices, row + 3, outer, nextRow + 3, nextOuter)
  }
}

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
