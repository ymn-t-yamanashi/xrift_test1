import { readFile, writeFile } from 'node:fs/promises'

const csvPath = new URL('../docs/data/shizuoka-ortho-road-widths.csv', import.meta.url)
const outputPath = new URL('../nihondaira-world/src/observedRoadCenters.ts', import.meta.url)
const rows = (await readFile(csvPath, 'utf8')).trim().split('\n').slice(1)
  .map(line => line.split(',').map(Number))
const extensionRows = (await readFile(new URL('../docs/data/shizuoka-ortho-road-edge-extensions.csv', import.meta.url), 'utf8'))
  .trim().split('\n').slice(1).map(line => line.split(',').map(Number))
rows.push(...extensionRows)
const ranges = [[105, 205], [1960, 2045], [3610, 3690], [4160, 4220], [4275, 4385],
  [4780, 4860], [5170, 5235], [5805, 5870], [6385, 6520]]
const smoothstep = t => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x) }
const sections = ranges.map(([from, to]) => {
  const samples = rows.filter(([station]) => station > from && station < to)
  if (!samples.length) throw new Error('白線候補がありません: ' + from)
  const knots = [[from, 0]]
  for (let station = from + 5; station < to; station += 5) {
    let total = 0, weight = 0
    for (const [at, negative, positive, score] of samples) {
      const w = score * Math.exp(-0.5 * ((at - station) / 8) ** 2)
      total += w * (positive - negative) / 2
      weight += w
    }
    const fade = smoothstep(Math.min(station - from, to - station) / 15)
    knots.push([station, Number((total / weight * fade).toFixed(3))])
  }
  knots.push([to, 0])
  return knots
})
const source = `import { NETWORK_ROAD_CENTERS } from './observedRoadNetworkProfiles'
import { LOCAL_ROAD_CENTERS } from './observedRoadLocalProfiles'

// 静岡県オルソ画像の白線候補の中点から推定した横方向の補正量。
// 生成方法は scripts/derive-observed-road-centers.mjs と docs/government-road-data.md。
export const OBSERVED_ROAD_CENTER_OFFSETS: readonly (readonly (readonly [number, number])[])[] = [
${sections.map(section => '  [\n' + section.map(([s, offset]) => '    [' + s + ', ' + offset + '],').join('\n') + '\n  ],').join('\n')}
]

const ALL_ROAD_CENTER_OFFSETS = [...OBSERVED_ROAD_CENTER_OFFSETS, ...NETWORK_ROAD_CENTERS, ...LOCAL_ROAD_CENTERS]

// 区間外は従来の中心線を使う。単調な三次補間で接続点の傾きを揃える。
export const getObservedRoadCenterOffset = (station: number) => {
  for (const section of ALL_ROAD_CENTER_OFFSETS) {
    if (station <= section[0][0] || station >= section[section.length - 1][0]) continue
    const slope = (i: number) => {
      if (i === 0 || i === section.length - 1) return 0
      const before = (section[i][1] - section[i - 1][1]) / (section[i][0] - section[i - 1][0])
      const after = (section[i + 1][1] - section[i][1]) / (section[i + 1][0] - section[i][0])
      return before * after <= 0 ? 0 : 2 * before * after / (before + after)
    }
    for (let i = 1; i < section.length; i++) {
      const [a, va] = section[i - 1], [b, vb] = section[i]
      if (station > b) continue
      const t = (station - a) / (b - a), t2 = t * t, t3 = t2 * t
      return (2 * t3 - 3 * t2 + 1) * va + (t3 - 2 * t2 + t) * (b - a) * slope(i - 1)
        + (-2 * t3 + 3 * t2) * vb + (t3 - t2) * (b - a) * slope(i)
    }
  }
  return 0
}
`
if (process.argv.includes('--check')) {
  if (await readFile(outputPath, 'utf8') !== source) throw new Error('道路中心補正の生成結果が一致しません')
} else await writeFile(outputPath, source)
