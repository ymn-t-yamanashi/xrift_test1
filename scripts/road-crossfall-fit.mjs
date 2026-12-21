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
