export interface RouteSegmentPoint {
  x: number
  y: number
  z: number
  distanceMeters: number
}

export interface NearestRouteProjection {
  nearestDistance: number
  nearestHeight: number
  nearestDistanceMeters: number
  signedLateralDistance: number
}

export interface RouteSegmentIndexNode {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
  readonly left?: RouteSegmentIndexNode
  readonly right?: RouteSegmentIndexNode
  readonly segmentIndices?: readonly number[]
}

export const createRouteSegmentIndex = (points: readonly RouteSegmentPoint[]): RouteSegmentIndexNode => {
  if (points.length < 2) throw new RangeError('道路中心線には2点以上必要です')

  const build = (segmentIndices: number[]): RouteSegmentIndexNode => {
    let minX = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let minZ = Number.POSITIVE_INFINITY
    let maxZ = Number.NEGATIVE_INFINITY
    for (const segmentIndex of segmentIndices) {
      const start = points[segmentIndex]
      const end = points[segmentIndex + 1]
      minX = Math.min(minX, start.x, end.x)
      maxX = Math.max(maxX, start.x, end.x)
      minZ = Math.min(minZ, start.z, end.z)
      maxZ = Math.max(maxZ, start.z, end.z)
    }

    if (segmentIndices.length <= 12) return { minX, maxX, minZ, maxZ, segmentIndices }
    const splitX = maxX - minX >= maxZ - minZ
    const orderedIndices = [...segmentIndices].sort((leftIndex, rightIndex) => {
      const leftStart = points[leftIndex]
      const leftEnd = points[leftIndex + 1]
      const rightStart = points[rightIndex]
      const rightEnd = points[rightIndex + 1]
      const leftCenter = splitX ? (leftStart.x + leftEnd.x) / 2 : (leftStart.z + leftEnd.z) / 2
      const rightCenter = splitX ? (rightStart.x + rightEnd.x) / 2 : (rightStart.z + rightEnd.z) / 2
      return leftCenter - rightCenter || leftIndex - rightIndex
    })
    const splitIndex = Math.floor(orderedIndices.length / 2)
    return {
      minX,
      maxX,
      minZ,
      maxZ,
      left: build(orderedIndices.slice(0, splitIndex)),
      right: build(orderedIndices.slice(splitIndex)),
    }
  }

  return build(Array.from({ length: points.length - 1 }, (_, index) => index))
}

// 同じ道路点列の索引を共有し、座標が変わった場合は再生成する。
const routeIndexCache = new WeakMap<readonly RouteSegmentPoint[], { index: RouteSegmentIndexNode; coordinates: Float64Array }>()
const freezeRouteIndex = (node: RouteSegmentIndexNode): RouteSegmentIndexNode => {
  if (node.left) freezeRouteIndex(node.left)
  if (node.right) freezeRouteIndex(node.right)
  if (node.segmentIndices) Object.freeze(node.segmentIndices)
  return Object.freeze(node)
}
export const getRouteSegmentIndex = (points: readonly RouteSegmentPoint[]) => {
  const cached = routeIndexCache.get(points)
  if (cached?.coordinates.length === points.length * 2) {
    let unchanged = true
    for (let i = 0; i < points.length; i++) {
      if (cached.coordinates[i * 2] !== points[i].x || cached.coordinates[i * 2 + 1] !== points[i].z) {
        unchanged = false; break
      }
    }
    if (unchanged) return cached.index
  }
  const index = freezeRouteIndex(createRouteSegmentIndex(points))
  const coordinates = new Float64Array(points.length * 2)
  for (let i = 0; i < points.length; i++) { coordinates[i * 2] = points[i].x; coordinates[i * 2 + 1] = points[i].z }
  routeIndexCache.set(points, { index, coordinates })
  return index
}

const getBoundsDistanceSquared = (x: number, z: number, node: RouteSegmentIndexNode) => {
  const dx = x < node.minX ? node.minX - x : x > node.maxX ? x - node.maxX : 0
  const dz = z < node.minZ ? node.minZ - z : z > node.maxZ ? z - node.maxZ : 0
  return dx * dx + dz * dz
}

export const getNearestRouteProjection = (
  x: number,
  z: number,
  points: readonly RouteSegmentPoint[],
  routeSegmentIndex: RouteSegmentIndexNode,
): NearestRouteProjection => {
  let nearestDistanceSquared = Number.POSITIVE_INFINITY
  let nearestSegmentIndex = Number.POSITIVE_INFINITY
  let nearestHeight = points[0].y
  let nearestDistanceMeters = points[0].distanceMeters

  const visit = (node: RouteSegmentIndexNode) => {
    if (getBoundsDistanceSquared(x, z, node) > nearestDistanceSquared) return
    if (node.segmentIndices) {
      for (const index of node.segmentIndices) {
        const start = points[index]
        const end = points[index + 1]
        const dx = end.x - start.x
        const dz = end.z - start.z
        const lengthSquared = dx * dx + dz * dz
        const fraction = lengthSquared === 0
          ? 0
          : Math.min(1, Math.max(0, ((x - start.x) * dx + (z - start.z) * dz) / lengthSquared))
        const nearestX = start.x + dx * fraction
        const nearestZ = start.z + dz * fraction
        const deltaX = x - nearestX
        const deltaZ = z - nearestZ
        const distanceSquared = deltaX * deltaX + deltaZ * deltaZ
        if (distanceSquared < nearestDistanceSquared || (distanceSquared === nearestDistanceSquared && index < nearestSegmentIndex)) {
          nearestDistanceSquared = distanceSquared
          nearestSegmentIndex = index
          nearestHeight = start.y + (end.y - start.y) * fraction
          nearestDistanceMeters = start.distanceMeters + (end.distanceMeters - start.distanceMeters) * fraction
        }
      }
      return
    }

    const left = node.left
    const right = node.right
    if (!left || !right) return
    const leftDistanceSquared = getBoundsDistanceSquared(x, z, left)
    const rightDistanceSquared = getBoundsDistanceSquared(x, z, right)
    if (leftDistanceSquared <= rightDistanceSquared) {
      visit(left)
      visit(right)
    } else {
      visit(right)
      visit(left)
    }
  }

  visit(routeSegmentIndex)
  const start = points[nearestSegmentIndex]
  const end = points[nearestSegmentIndex + 1]
  const dx = end.x - start.x
  const dz = end.z - start.z
  const length = Math.hypot(dx, dz) || 1
  const signedLateralDistance = (-(x - start.x) * dz + (z - start.z) * dx) / length
  return {
    nearestDistance: Math.sqrt(nearestDistanceSquared),
    nearestHeight,
    nearestDistanceMeters,
    signedLateralDistance,
  }
}
