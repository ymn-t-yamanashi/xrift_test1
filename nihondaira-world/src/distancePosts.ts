import { BufferGeometry, CanvasTexture, Float32BufferAttribute, SRGBColorSpace } from 'three'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { TUNNEL, type RoadPoint } from './route'
import { TUNNEL_INNER_HALF_WIDTH } from './tunnelTerrain'
import { getRouteHorizontalLength, getRouteStationAtHorizontalDistance } from './routeMeasure'

export const DISTANCE_POST_SPACING = 100
export const DISTANCE_POST_SETBACK = 1.05
const tileWidth = 128, tileHeight = 48, columns = 8, padding = 2.5

export const getDistancePostTile = (index: number, count: number) => {
  const rows = Math.ceil(count / columns), width = columns * tileWidth, height = rows * tileHeight
  const x = (index % columns) * tileWidth, y = Math.floor(index / columns) * tileHeight
  return { x, y, width, height, u0: (x + padding) / width, u1: (x + tileWidth - padding) / width,
    v0: 1 - (y + tileHeight - padding) / height, v1: 1 - (y + padding) / height }
}

export interface DistancePostPlacement {
  distance: number; station: number; x: number; y: number; z: number; yaw: number; mounted: boolean
}

// 番号と間隔はモデル起点基準の暫定値。隧道内は壁面へ取り付ける。
export const createDistancePostPlacements = (
  points: readonly RoadPoint[], groundHeight: (x: number, z: number) => number,
): DistancePostPlacement[] => Array.from({ length: Math.floor(getRouteHorizontalLength(points) / DISTANCE_POST_SPACING) + 1 }, (_, i) => {
  const distance = i * DISTANCE_POST_SPACING, station = getRouteStationAtHorizontalDistance(distance, points)
  const p = getRoadRenderPointAtDistance(station, points)
  const normal = getRoadCorridorNormalAtDistance(points, station), side = i % 2 === 0 ? 1 : -1
  const mounted = station >= TUNNEL.fromMeters && station <= TUNNEL.toMeters
  const offset = mounted ? TUNNEL_INNER_HALF_WIDTH - 0.055 : getRoadSurfaceWidthAtDistance(station) / 2 + DISTANCE_POST_SETBACK
  const x = p.x + normal.x * offset * side, z = p.z + normal.z * offset * side
  const heading = Math.atan2(normal.z, -normal.x)
  return { distance, station, x, z, y: mounted ? p.y : groundHeight(x, z), yaw: mounted ? heading - side * Math.PI / 2 : heading, mounted }
})

export const createDistancePostAtlas = (posts: readonly DistancePostPlacement[]) => {
  const canvas = document.createElement('canvas')
  const first = getDistancePostTile(0, posts.length)
  canvas.width = first.width; canvas.height = first.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('距離標のCanvasを作成できません')
  posts.forEach((post, index) => {
    const { x, y } = getDistancePostTile(index, posts.length)
    context.fillStyle = '#f4f0e7'
    context.fillRect(x, y, tileWidth, tileHeight)
    context.strokeStyle = '#bd4b3f'; context.lineWidth = 2
    context.strokeRect(x + 2, y + 2, tileWidth - 4, tileHeight - 4)
    context.fillStyle = '#1f2c38'; context.textAlign = 'center'; context.textBaseline = 'middle'
    context.font = 'bold 13px sans-serif'
    context.fillText(`${(post.distance / 1000).toFixed(1)} km`, x + tileWidth / 2, y + 16)
    context.font = 'bold 9px sans-serif'
    context.fillText('起点から', x + tileWidth / 2, y + 34)
  })
  const texture = new CanvasTexture(canvas)
  texture.name = 'distance-post-atlas'
  texture.colorSpace = SRGBColorSpace
  return texture
}

// 両方向から文字を読めるよう、各面の頂点と共有画像の座標を作る。
export const createDistancePostLabelGeometry = (posts: readonly DistancePostPlacement[]) => {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  posts.forEach((post, index) => {
    const tile = getDistancePostTile(index, posts.length), c = Math.cos(post.yaw), s = Math.sin(post.yaw)
    for (const face of [-1, 1]) {
      const base = positions.length / 3
      for (const [x, y, u, v] of [
        [-0.38 * face, -0.145, tile.u0, tile.v0], [0.38 * face, -0.145, tile.u1, tile.v0],
        [0.38 * face, 0.145, tile.u1, tile.v1], [-0.38 * face, 0.145, tile.u0, tile.v1],
      ]) {
        const z = face * 0.056
        positions.push(post.x + c * x + s * z, post.y + 1.18 + y, post.z - s * x + c * z)
        uvs.push(u, v)
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
