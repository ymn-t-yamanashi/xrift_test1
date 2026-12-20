import { getRoadSurfaceWidthAtDistance, WORLD_CONFIG } from './constants'

export const getTerrainRoadCutDistance = (distanceMeters: number) =>
  getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + WORLD_CONFIG.terrainRoadCutMargin - WORLD_CONFIG.terrainRoadCutOverlap

export const getTerrainCutFraction = (firstClearance: number, secondClearance: number) =>
  firstClearance / (firstClearance - secondClearance)
