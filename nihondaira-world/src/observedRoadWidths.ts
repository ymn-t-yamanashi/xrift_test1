import { OBSERVED_ROAD_WIDTH_EXTENSIONS } from './observedRoadWidthExtensions'
import { NETWORK_ROAD_SPANS } from './observedRoadNetworkProfiles'
import { LOCAL_ROAD_SPANS } from './observedRoadLocalProfiles'

// 静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像から推定した外側白線の間隔。
// null は従来の代表幅へ戻す接続点。撮影後の変更と遮蔽による誤差を含む。
// 出典と照合方法は docs/government-road-data.md。
const BASE_ROAD_LINE_SPANS = [
  [[105, null], [120, 6.3], [140, 6.4], [155, 6.1], [175, 6.3], [190, 6.1], [205, null]],
  [[1960, null], [1970, 6.0], [2015, 6.0], [2035, 5.7], [2045, null]],
  [[3610, null], [3620, 8.7], [3625, 9.1], [3640, 9.0], [3655, 8.9], [3660, 8.1],
    [3665, 7.6], [3670, 6.9], [3675, 7.1], [3690, null]],
  [[4275, null], [4295, 7.9], [4330, 7.9], [4335, 7.9], [4350, 7.9],
    [4355, 7.8], [4360, 7.5], [4365, 7.6], [4370, 7.9], [4385, null]],
  [[4780, null], [4790, 6.3], [4795, 7.3], [4800, 8.2], [4810, 8.0], [4825, 7.9],
    [4830, 7.7], [4840, 7.2], [4860, null]],
  [[5170, null], [5185, 6.5], [5190, 6.4], [5205, 6.8], [5210, 7.0], [5215, 7.1], [5235, null]],
  [[5490, null], [5505, 6.6], [5510, 6.6], [5515, 7.0], [5520, 7.0], [5535, null]],
  [[6385, null], [6400, 6.8], [6425, 6.8], [6435, 6.6], [6455, 6.8], [6470, null]],
] as const

export const OBSERVED_ROAD_LINE_SPANS = [...BASE_ROAD_LINE_SPANS, ...OBSERVED_ROAD_WIDTH_EXTENSIONS, ...NETWORK_ROAD_SPANS, ...LOCAL_ROAD_SPANS]

// 現行モデルでは白線中心を車道端の0.18m内側に置く。
export const getObservedRoadWidth = (station: number, baselineWidth: number) => {
  for (const section of OBSERVED_ROAD_LINE_SPANS) {
    if (station <= section[0][0] || station >= section[section.length - 1][0]) continue
    const widths = section.map(([, span]) => span === null ? baselineWidth : span + 0.36)
    // 単調な区間で傾きを共有し、白線の折れと補間時の行き過ぎを防ぐ。
    const slope = (i: number) => {
      if (i === 0 || i === section.length - 1) return 0
      const before = (widths[i] - widths[i - 1]) / (section[i][0] - section[i - 1][0])
      const after = (widths[i + 1] - widths[i]) / (section[i + 1][0] - section[i][0])
      return before * after <= 0 ? 0 : 2 * before * after / (before + after)
    }
    for (let i = 1; i < section.length; i++) {
      const [a] = section[i - 1], [b] = section[i]
      if (station > b) continue
      const t = (station - a) / (b - a)
      const t2 = t * t, t3 = t2 * t, length = b - a
      return (2 * t3 - 3 * t2 + 1) * widths[i - 1] + (t3 - 2 * t2 + t) * length * slope(i - 1)
        + (-2 * t3 + 3 * t2) * widths[i] + (t3 - t2) * length * slope(i)
    }
  }
  return baselineWidth
}
