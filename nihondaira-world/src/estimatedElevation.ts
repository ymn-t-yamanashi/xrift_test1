import { SHIZUOKA_ROAD_PROFILE } from './shizuokaRoadProfile'

// 公開地表から推定した縦断を単調性を保つ三次補間でつなぐ。
// 隧道区間は補間値。起終点は公開LP格子の高低差に合わせる。
const profile = SHIZUOKA_ROAD_PROFILE
const tangents = (() => {
  const spans = profile.slice(1).map((p, i) => p[0] - profile[i][0])
  const grades = spans.map((span, i) => (profile[i + 1][1] - profile[i][1]) / span)
  const result = [grades[0]]
  for (let i = 1; i < profile.length - 1; i += 1) {
    const a = grades[i - 1], b = grades[i]
    if (a * b <= 0) result.push(0)
    else {
      const w1 = 2 * spans[i] + spans[i - 1], w2 = spans[i] + 2 * spans[i - 1]
      result.push((w1 + w2) / (w1 / a + w2 / b))
    }
  }
  return [...result, grades[grades.length - 1]]
})()

export const getEstimatedRouteHeight = (distanceMeters: number) => {
  const distance = Math.max(profile[0][0], Math.min(profile[profile.length - 1][0], distanceMeters))
  let low = 0, high = profile.length - 1
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (profile[mid][0] <= distance) low = mid
    else high = mid
  }
  const a = profile[low], b = profile[high], span = b[0] - a[0], t = (distance - a[0]) / span
  const t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * span * tangents[low]
    + (-2 * t3 + 3 * t2) * b[1] + (t3 - t2) * span * tangents[high]
}
