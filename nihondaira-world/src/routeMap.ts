import { ROAD_CENTERLINE_POINTS } from './route'

export const ROUTE_MAP_VIEW_WIDTH = 200
export const ROUTE_MAP_VIEW_HEIGHT = 150
const VIEW_PADDING = 12

const ROUTE_BOUNDS = ROAD_CENTERLINE_POINTS.reduce(
  (bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    maxX: Math.max(bounds.maxX, point.x),
    minZ: Math.min(bounds.minZ, point.z),
    maxZ: Math.max(bounds.maxZ, point.z),
  }),
  { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity },
)

const MAP_SCALE = Math.min(
  (ROUTE_MAP_VIEW_WIDTH - VIEW_PADDING * 2) / (ROUTE_BOUNDS.maxX - ROUTE_BOUNDS.minX),
  (ROUTE_MAP_VIEW_HEIGHT - VIEW_PADDING * 2) / (ROUTE_BOUNDS.maxZ - ROUTE_BOUNDS.minZ),
)
const MAP_OFFSET_X = (ROUTE_MAP_VIEW_WIDTH - (ROUTE_BOUNDS.maxX - ROUTE_BOUNDS.minX) * MAP_SCALE) / 2
const MAP_OFFSET_Y = (ROUTE_MAP_VIEW_HEIGHT - (ROUTE_BOUNDS.maxZ - ROUTE_BOUNDS.minZ) * MAP_SCALE) / 2

export const getRouteMapPosition = (x: number, z: number) => {
  const mapX = Math.min(ROUTE_BOUNDS.maxX, Math.max(ROUTE_BOUNDS.minX, x))
  const mapZ = Math.min(ROUTE_BOUNDS.maxZ, Math.max(ROUTE_BOUNDS.minZ, z))

  return {
    x: MAP_OFFSET_X + (mapX - ROUTE_BOUNDS.minX) * MAP_SCALE,
    y: MAP_OFFSET_Y + (ROUTE_BOUNDS.maxZ - mapZ) * MAP_SCALE,
  }
}
