export const getBenchmarkRouteMotion = (
  startMeters: number, elapsedSeconds: number, speedMetersPerSecond: number, routeLengthMeters: number,
) => {
  if (![startMeters, elapsedSeconds, speedMetersPerSecond, routeLengthMeters].every(Number.isFinite)
    || startMeters < 0 || startMeters > routeLengthMeters || elapsedSeconds < 0
    || speedMetersPerSecond <= 0 || routeLengthMeters <= 0) {
    throw new RangeError('ベンチ移動の駅程・時間・速度が不正です')
  }
  const phase = (startMeters + elapsedSeconds * speedMetersPerSecond) % (routeLengthMeters * 2)
  return phase <= routeLengthMeters
    ? { distanceMeters: phase, direction: 1 as const }
    : { distanceMeters: routeLengthMeters * 2 - phase, direction: -1 as const }
}
