// 承認未確認の標高データを使わず、仮の縦断勾配を積分して相対高さを求める。
// 勾配は現地測量値ではない。単位は距離・高さともにm。
export const ESTIMATED_GRADE_PROFILE = [
  { distanceMeters: 0, grade: 0.02 },
  { distanceMeters: 2500, grade: 0.05 },
  { distanceMeters: 5000, grade: 0.03 },
  { distanceMeters: 7000, grade: 0 },
] as const

// 実景紹介では登り途中にも起伏がある。駅程と振幅は測量値を使わない仮定。
export const ESTIMATED_UNDULATIONS = [
  { from: 470, to: 1020, amplitude: 4.8 },
  { from: 1490, to: 2190, amplitude: -6.3 },
  { from: 2840, to: 3380, amplitude: 5.2 },
  { from: 3810, to: 4520, amplitude: -6.0 },
  { from: 4880, to: 5490, amplitude: 5.4 },
  { from: 5960, to: 6410, amplitude: -3.8 },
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
  for (const { from, to, amplitude } of ESTIMATED_UNDULATIONS) {
    if (distance <= from || distance >= to) continue
    const t = (distance - from) / (to - from)
    // 区間の端で高さと勾配が元の縦断に滑らかにつながる。
    height += amplitude * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t) ** 2
  }
  return height
}
