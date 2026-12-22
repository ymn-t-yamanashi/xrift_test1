// 静岡県2021年オルソの明部から概算した横位置。CC BY 4.0。
// 両端は従来の道路中心へ接続する。標高と道路中心線は変更しない。
export const OBSERVED_ORANGE_CENTERLINE_OFFSETS = [
  [4200, 0], [4205, 0.3], [4210, 0.2], [4215, -0.1], [4220, -0.3],
  [4225, -0.5], [4235, -0.7], [4240, -0.6], [4245, -0.1],
  [4255, 0.1], [4270, -0.2], [4295, -0.4], [4305, -0.3],
  [4320, -0.2], [4325, 0], [4345, 0.2], [4360, 0], [4375, 0.2], [4380, 0],
] as const

export const getObservedOrangeCenterlineOffset = (distance: number) => {
  const points = OBSERVED_ORANGE_CENTERLINE_OFFSETS
  if (distance <= points[0][0] || distance >= points[points.length - 1][0]) return 0
  let lo = 0, hi = points.length - 1
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (points[mid][0] <= distance) lo = mid
    else hi = mid
  }
  const [a, b] = [points[lo], points[hi]]
  const t = (distance - a[0]) / (b[0] - a[0])
  return a[1] * (1 - t) + b[1] * t
}
