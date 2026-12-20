import { ROAD_CROSSFALL_PROFILE } from './roadCrossfallData'

// 片勾配は公開地表の左右差と曲率からの推定。道路中心の縦断高は維持する。
export const ROAD_CROSSFALL = 0.02

export const getRoadCrossfallCoefficients = (distanceMeters: number): readonly [number, number] => {
  const profile = ROAD_CROSSFALL_PROFILE
  if (distanceMeters <= profile[0][0]) return [profile[0][1], profile[0][2]]
  const last = profile.length - 1
  if (distanceMeters >= profile[last][0]) return [profile[last][1], profile[last][2]]
  const i = Math.min(last - 1, Math.floor(distanceMeters / 10))
  const a = profile[i], b = profile[i + 1], t = (distanceMeters - a[0]) / (b[0] - a[0])
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

// 正の横位置は getRouteNormal の方向に沿う。
export const getRoadCrossfallHeight = (lateralOffsetMeters: number, distanceMeters: number) => {
  if (lateralOffsetMeters === 0) return 0
  const [crown, bank] = getRoadCrossfallCoefficients(distanceMeters)
  return -Math.abs(lateralOffsetMeters) * crown + lateralOffsetMeters * bank
}

export const getRoadCrossfallSlope = (lateralOffsetMeters: number, distanceMeters: number) => {
  const [crown, bank] = getRoadCrossfallCoefficients(distanceMeters)
  return -Math.sign(lateralOffsetMeters) * crown + bank
}
