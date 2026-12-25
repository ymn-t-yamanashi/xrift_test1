export type InitialRouteWarmupSample = { distanceMeters: number; eyeHeight: number }

const WARMUP_BEHIND_METERS = 75
const WARMUP_AHEAD_METERS = 75

export const createInitialRouteWarmupSamples = (
  routeStart: number, routeEnd: number, spawnDistance: number,
): InitialRouteWarmupSample[] => {
  if (![routeStart, routeEnd, spawnDistance].every(Number.isFinite) || routeEnd < routeStart
    || spawnDistance < routeStart || spawnDistance > routeEnd) throw new RangeError('経路ウォームアップ範囲が不正です')
  const start = Math.max(routeStart, spawnDistance - WARMUP_BEHIND_METERS)
  const end = Math.min(routeEnd, spawnDistance + WARMUP_AHEAD_METERS)
  const samples: InitialRouteWarmupSample[] = []
  const addRange = (step: number, eyeHeight: number) => {
    const first = Math.ceil(start / step) * step
    for (let distanceMeters = first; distanceMeters <= end; distanceMeters += step) {
      samples.push({ distanceMeters, eyeHeight })
    }
    samples.push({ distanceMeters: spawnDistance, eyeHeight })
  }
  addRange(50, 1.65)
  addRange(100, 13.65)
  return samples.sort((a, b) => a.distanceMeters - b.distanceMeters || a.eyeHeight - b.eyeHeight)
}
