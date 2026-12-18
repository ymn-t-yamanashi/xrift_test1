import {
  PREVIOUS_ROUTE_START_OFFSET_METERS,
  ROAD_CENTERLINE_POINTS,
  type RoadPoint,
} from './route'

export const ROUTE_NICKNAMES = [
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 200, name: 'アンデス直線' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 200, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 400, name: 'S字' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 400, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 500, name: '小おでん' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 500, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 700, name: 'おでん屋コーナー' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 700, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 900, name: 'Z2コーナー' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 900, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 1100, name: 'ヘアピン' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 1100, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 1400, name: '２輪スリップ' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 2000, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 2301, name: '料金所跡最終コーナー' },
] as const

export const getRouteDistance = (
  x: number,
  z: number,
  points: readonly RoadPoint[] = ROAD_CENTERLINE_POINTS,
) => {
  let nearestDistanceSquared = Number.POSITIVE_INFINITY
  let routeDistance = 0

  for (let index = 0; index < points.length - 1; index += 1) {
    const startPoint = points[index]
    const endPoint = points[index + 1]
    const dx = endPoint.x - startPoint.x
    const dz = endPoint.z - startPoint.z
    const lengthSquared = dx * dx + dz * dz
    const fraction = lengthSquared === 0
      ? 0
      : Math.min(1, Math.max(0, ((x - startPoint.x) * dx + (z - startPoint.z) * dz) / lengthSquared))
    const nearestX = startPoint.x + dx * fraction
    const nearestZ = startPoint.z + dz * fraction
    const distanceSquared = (x - nearestX) ** 2 + (z - nearestZ) ** 2

    if (distanceSquared < nearestDistanceSquared) {
      nearestDistanceSquared = distanceSquared
      routeDistance = startPoint.distanceMeters
        + (endPoint.distanceMeters - startPoint.distanceMeters) * fraction
    }
  }

  return routeDistance
}

export const getRouteProgress = (x: number, z: number) => {
  const distanceMeters = getRouteDistance(x, z)
  const previousRouteDistanceMeters = PREVIOUS_ROUTE_START_OFFSET_METERS + distanceMeters
  const nickname = ROUTE_NICKNAMES.find(({ fromMeters, toMeters }) =>
    previousRouteDistanceMeters >= fromMeters && previousRouteDistanceMeters < toMeters,
  )?.name ?? '通称未確認'

  return {
    distanceMeters,
    kilometerPostMeters: Math.round(distanceMeters / 100) * 100,
    nickname,
  }
}
