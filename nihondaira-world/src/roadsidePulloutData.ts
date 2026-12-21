// 静岡県2021年オルソ画像で見える路端の張り出し。用途・寸法は未確認。
export const ROADSIDE_PULLOUT = {
  from: 2269, to: 2292, side: -1,
  widths: [[2269, 0], [2273, 1.5], [2276, 3.2], [2281, 3.1],
    [2285, 2.6], [2288, 1.6], [2292, 0]],
} as const

export const getRoadsidePulloutWidth = (station: number) => {
  const { from, to, widths } = ROADSIDE_PULLOUT
  if (station <= from || station >= to) return 0
  const slope = (i: number) => {
    if (i === 0 || i === widths.length - 1) return 0
    const before = (widths[i][1] - widths[i - 1][1]) / (widths[i][0] - widths[i - 1][0])
    const after = (widths[i + 1][1] - widths[i][1]) / (widths[i + 1][0] - widths[i][0])
    return before * after <= 0 ? 0 : 2 * before * after / (before + after)
  }
  for (let i = 1; i < widths.length; i++) {
    const [a, wa] = widths[i - 1], [b, wb] = widths[i]
    if (station <= b) {
      const t = (station - a) / (b - a), t2 = t * t, t3 = t2 * t
      return (2 * t3 - 3 * t2 + 1) * wa + (t3 - 2 * t2 + t) * (b - a) * slope(i - 1)
        + (-2 * t3 + 3 * t2) * wb + (t3 - t2) * (b - a) * slope(i)
    }
  }
  return 0
}
