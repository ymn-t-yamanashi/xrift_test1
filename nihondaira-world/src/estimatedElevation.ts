// 承認未確認の標高データを使わず、仮の縦断勾配を積分して相対高さを求める。
// 勾配は現地測量値ではない。単位は距離・高さともにm。
export const ESTIMATED_GRADE_PROFILE = [
  { distanceMeters: 0, grade: 0.02 },
  { distanceMeters: 2500, grade: 0.05 },
  { distanceMeters: 5000, grade: 0.03 },
  { distanceMeters: 7000, grade: 0 },
] as const

export const getEstimatedRouteHeight = (distanceMeters: number) => {
  const distance = Math.max(0, Math.min(distanceMeters, ESTIMATED_GRADE_PROFILE[ESTIMATED_GRADE_PROFILE.length - 1].distanceMeters))
  let height = 0
  for (let index = 0; index < ESTIMATED_GRADE_PROFILE.length - 1; index += 1) {
    const start = ESTIMATED_GRADE_PROFILE[index]
    const end = ESTIMATED_GRADE_PROFILE[index + 1]
    const span = end.distanceMeters - start.distanceMeters
    const offset = Math.max(0, Math.min(span, distance - start.distanceMeters))
    height += start.grade * offset + (end.grade - start.grade) * offset ** 2 / (2 * span)
    if (distance <= end.distanceMeters) break
  }
  return height
}
