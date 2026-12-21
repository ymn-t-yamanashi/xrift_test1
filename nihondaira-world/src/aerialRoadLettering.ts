import { BufferGeometry, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, RGBAFormat } from 'three'
import { AERIAL_LETTERING, AERIAL_LETTERING_2350, AERIAL_ORANGE_MARKING_3520 } from './aerialRoadLetteringData'
import { getAerialCurveMarkingPosition } from './aerialCurveMarkings'
import { ROAD_SURFACE_Y_OFFSET_METERS } from './constants'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { getRoadRenderPointAtDistance } from './roadGeometry'
import { type RoadPoint } from './route'
import { getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'

export type AerialLetteringSection = {
  readonly start: number; readonly offset: number; readonly step: number
  readonly width: number; readonly height: number; readonly alpha: readonly (readonly number[])[]
  readonly tint?: string
}

export const AERIAL_LETTERING_SECTIONS: readonly AerialLetteringSection[] = [
  AERIAL_LETTERING_2350, AERIAL_ORANGE_MARKING_3520, AERIAL_LETTERING,
]

export const createAerialRoadLetteringTexture = ({ width, height, alpha }: AerialLetteringSection) => {
  const scale = 8, textureWidth = width * scale, textureHeight = height * scale
  const pixels = new Uint8Array(textureWidth * textureHeight * 4)
  const sample = (x: number, y: number) => x < 0 || x >= width || y < 0 || y >= height ? 0 : alpha[y][x] / 255
  const interpolate = (a: number, b: number, c: number, d: number, t: number) =>
    b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  // 画像の画素を補間し、塗装の境界を滑らかにする。
  for (let y = 0; y < textureHeight; y++) for (let x = 0; x < textureWidth; x++) {
    const sx = (x + 0.5) / scale - 0.5, sy = (y + 0.5) / scale - 0.5
    const ix = Math.floor(sx), iy = Math.floor(sy), tx = sx - ix, ty = sy - iy
    const rows = [0, 1, 2, 3].map(r => interpolate(sample(ix - 1, iy + r - 1), sample(ix, iy + r - 1),
      sample(ix + 1, iy + r - 1), sample(ix + 2, iy + r - 1), tx))
    const value = interpolate(rows[0], rows[1], rows[2], rows[3], ty)
    const edge = Math.max(0, Math.min(1, (value - 0.36) / 0.28)), i = (y * textureWidth + x) * 4
    pixels[i] = pixels[i + 1] = pixels[i + 2] = 255
    pixels[i + 3] = Math.round(255 * edge * edge * (3 - 2 * edge))
  }
  const texture = new DataTexture(pixels, textureWidth, textureHeight, RGBAFormat)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export const createAerialRoadLetteringGeometry = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode, section: AerialLetteringSection,
) => {
  const { start, offset, step, width, height } = section
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const columns = 40, rows = 8
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const u = col / columns, v = row / rows
    const { x, z } = getAerialCurveMarkingPosition(start + u * width * step, offset + v * height * step)
    const projection = getNearestRouteProjection(x, z, points, index)
    const frame = getRoadRenderPointAtDistance(projection.nearestDistanceMeters, points)
    positions.push(x, frame.y + ROAD_SURFACE_Y_OFFSET_METERS
      + getRoadCrossfallHeight(projection.signedLateralDistance, projection.nearestDistanceMeters) + 0.012, z)
    uvs.push(u, v)
    if (row < rows && col < columns) {
      const i = row * (columns + 1) + col, next = i + columns + 1
      indices.push(i, next, i + 1, i + 1, next, next + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
