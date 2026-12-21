import { ambientRandom, getAmbientTunnelAmount, type AmbientBirdSite } from './ambientAudio'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { getRoadCorridorNormalAtDistance, getRoadRenderPointAtDistance } from './roadGeometry'
import { createRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
import { TUNNEL, type RoadPoint } from './route'
import { getTerrainHeight } from './terrainHeight'
import { getVegetationKind, isMappedForest } from './vegetationMap'
import { getForestLandUseCoverage } from './landUseTint'

// 鳥の位置は森林区分に基づく推定。種や実際の生息地点を表さない。
export const createAmbientHabitat = (points: readonly RoadPoint[]) => {
  const index = createRouteSegmentIndex(points), sites: AmbientBirdSite[] = []
  const random = ambientRandom(37119)
  for (let station = 50; station < 6450; station += 90) {
    if (station > TUNNEL.fromMeters - 70 && station < TUNNEL.toMeters + 70) continue
    const p = getRoadRenderPointAtDistance(station, points), n = getRoadCorridorNormalAtDistance(points, station)
    for (const side of [-1, 1]) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const offset = side * (15 + random() * 25)
        const x = p.x + n.x * offset, z = p.z + n.z * offset
        if (!isMappedForest(getVegetationKind(x, z, 0)) && getForestLandUseCoverage(x, z) < 0.75) continue
        const q = getNearestRouteProjection(x, z, points, index)
        if (q.nearestDistance < getRoadSurfaceWidthAtDistance(q.nearestDistanceMeters) / 2 + 8) continue
        const ground = getTerrainHeight(x, z, points, index).height
        sites.push({ x, z, y: ground + 3 + random() * 4, seed: Math.floor(random() * 0x7fffffff) })
        break
      }
    }
  }
  const getTunnelAmount = (x: number, y: number, z: number) => {
    const q = getNearestRouteProjection(x, z, points, index)
    return getAmbientTunnelAmount(q.nearestDistanceMeters, q.nearestDistance, y - q.nearestHeight,
      TUNNEL.fromMeters, TUNNEL.toMeters)
  }
  return { sites, getTunnelAmount }
}
