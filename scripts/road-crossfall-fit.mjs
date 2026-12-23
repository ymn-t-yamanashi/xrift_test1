// 県LP地表の左右差を使う。標高は路面の現地測量値ではない。
export const readCrossfallSamples = (csv) => {
  const [header, ...lines] = csv.trimEnd().split(/\r?\n/)
  if (header !== 'station_m,-2.5,-2,-1.5,-1,0,1,1.5,2,2.5') throw Error('横断CSVの列が一致しません')
  return lines.map(line => line.split(',').map(value => value === '' ? null : Number(value)))
}

const smooth = (x) => {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}

export const fitRoadCrossfallProfile = (baseline, samples) => {
  // 10m間隔の断面と±1m・±2mを生成に使う。残りの断面と横位置は照合用。
  const training = samples.filter(([s, ...h]) => s % 10 === 0 && s >= 40 && s < 6600
    && !(s >= 5620 && s <= 5800) && h.every(Number.isFinite)).map(([s, , hm2, , hm1, h0, hp1, , hp2]) => {
    const crown2 = (2 * h0 - hm2 - hp2) / 4
    const crown1 = (2 * h0 - hm1 - hp1) / 2
    const bank2 = (hp2 - hm2) / 4
    const bank1 = (hp1 - hm1) / 2
    const crown = (crown1 + crown2) / 2, bank = (bank1 + bank2) / 2
    // 地表の段差や局所的なずれが大きい断面の影響を抑える。
    const quality = Math.min(1, 0.08 / Math.max(0.001, Math.abs(crown), Math.abs(bank)))
    return { s, crown, bank, quality }
  })
  return baseline.map(([s, oldCrown, oldBank]) => {
    const fade = smooth((s - 40) / 30) * smooth((6590 - s) / 40)
      * (s < 5620 ? smooth((5620 - s) / 40) : s > 5800 ? smooth((s - 5800) / 40) : 0)
    if (!fade) return [s, oldCrown, oldBank]
    let total = 0, crown = 0, bank = 0, nearest = Infinity
    for (const row of training) {
      const distance = Math.abs(row.s - s)
      if (distance > 30) continue
      nearest = Math.min(nearest, distance)
      const weight = Math.exp(-0.5 * (distance / 10) ** 2) * row.quality
      total += weight
      crown += weight * row.crown
      bank += weight * row.bank
    }
    if (!total) return [s, oldCrown, oldBank]
    const blend = fade * (1 - smooth((nearest - 10) / 20))
    const c = Math.max(0, Math.min(0.04, crown / total))
    const b = Math.max(-0.08, Math.min(0.08, bank / total))
    const round = x => Number(x.toFixed(6))
    return [s, round(oldCrown + (c - oldCrown) * blend), round(oldBank + (b - oldBank) * blend)]
  })
}

// 線形を更新した区間では5m間隔の標本も使って横断面を再推定する。
// 前後10〜20mで通常の推定値に接続する。
export const refineUpdatedRoadCrossfall = (profile, samples) => {
  const windows = [[2040, 2160, 20], [2960, 3025, 10]]
  const rows = samples.filter(([s, ...h]) => windows.some(([start, end]) => s >= start - 40 && s <= end + 40)
    && h.every(Number.isFinite))
  return profile.map(([s, oldCrown, oldBank]) => {
    const window = windows.find(([start, end]) => s > start && s < end)
    if (!window) return [s, oldCrown, oldBank]
    const [start, end, fade] = window
    const blend = smooth(Math.min(s - start, end - s) / fade)
    if (!blend) return [s, oldCrown, oldBank]
    let crown = oldCrown, bank = oldBank
    for (let iteration = 0; iteration < 4; iteration++) {
      let aa = 2, ab = 0, bb = 2, ay = 2 * oldCrown, by = 2 * oldBank
      for (const [at, ...heights] of rows) {
        if (Math.abs(at - s) > 36) continue
        const weight = Math.exp(-0.5 * ((at - s) / 12) ** 2)
        for (const [column, u] of [[1, -2], [3, -1], [5, 1], [7, 2]]) {
          const y = heights[column] - heights[4], x = -Math.abs(u)
          const residual = y - (x * crown + u * bank)
          const w = weight * Math.min(1, 0.06 / Math.max(1e-9, Math.abs(residual)))
          aa += w * x * x; ab += w * x * u; bb += w * u * u
          ay += w * x * y; by += w * u * y
        }
      }
      const determinant = aa * bb - ab * ab
      crown = Math.max(0, Math.min(0.04, (ay * bb - by * ab) / determinant))
      bank = Math.max(-0.08, Math.min(0.08, (by * aa - ay * ab) / determinant))
    }
    const round = x => Number(x.toFixed(6))
    return [s, round(oldCrown + (crown - oldCrown) * blend), round(oldBank + (bank - oldBank) * blend)]
  })
}
