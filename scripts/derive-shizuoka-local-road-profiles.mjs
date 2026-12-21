import { readFile, writeFile } from 'node:fs/promises'

const input = new URL('../docs/data/shizuoka-local-road-edges.csv', import.meta.url)
const output = new URL('../nihondaira-world/src/observedRoadLocalProfiles.ts', import.meta.url)
const rows = (await readFile(input, 'utf8')).trim().split('\n').slice(1).map(line => line.split(',').map(Number))
const ranges = [[1306, 1324], [2272, 2282], [2980, 3006]]
const smooth = t => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x) }
const median = values => { const a = [...values].sort((x, y) => x - y); return a[Math.floor(a.length / 2)] }
const widths = [], centers = []
for (const [first, last] of ranges) {
  // 偶数mを生成に使い、奇数mと半m位置は照合用に残す。
  const samples = rows.filter(([s, , , qa, qb]) => s >= first && s <= last && s % 2 === 0 && Math.min(qa, qb) >= 25)
  if (samples.length < 5) throw new Error(`白線候補が不足しています ${first}m`)
  const span = [[first - 10, null]], center = [[first - 10, 0]]
  for (let at = first; at <= last; at += 2) {
    const near = samples.filter(([s]) => Math.abs(s - at) <= 6)
    if (!near.length) throw new Error(`近傍の白線候補がありません ${at}m`)
    const midA = median(near.map(r => r[1])), midB = median(near.map(r => r[2]))
    let a = 0, b = 0, sum = 0
    for (const [s, negative, positive, qa, qb] of near) {
      if (Math.abs(negative - midA) > 0.4 || Math.abs(positive - midB) > 0.4) continue
      const w = Math.min(qa, qb, 90) * Math.exp(-0.5 * ((s - at) / 4) ** 2)
      a += w * negative; b += w * positive; sum += w
    }
    if (!sum) throw new Error(`白線候補が不安定です ${at}m`)
    const fade = smooth(Math.min(at - first + 10, last + 10 - at) / 10)
    const baseline = 5.64
    span.push([at, +((baseline + ((a + b) / sum - baseline) * fade)).toFixed(3)])
    center.push([at, +(((b - a) / (2 * sum)) * fade).toFixed(3)])
  }
  span.push([last + 10, null]); center.push([last + 10, 0])
  widths.push(span); centers.push(center)
}
const table = (name, sections, nullable) =>
  `export const ${name}: readonly (readonly (readonly [number, ${nullable ? 'number | null' : 'number'}])[])[] = [\n` +
  sections.map(section => '  [\n' + section.map(([s, v]) => `    [${s}, ${v === null ? 'null' : v}],`).join('\n') + '\n  ],').join('\n') + '\n]\n'
const source = '// 静岡県2021年オルソ画像の白線候補を加工。CC BY 4.0。\n' +
  '// scripts/derive-shizuoka-local-road-profiles.mjs で生成する。\n' +
  table('LOCAL_ROAD_SPANS', widths, true) + '\n' + table('LOCAL_ROAD_CENTERS', centers, false)
if (process.argv.includes('--check')) {
  if (await readFile(output, 'utf8') !== source) throw new Error('道路補正の生成結果が一致しません')
} else await writeFile(output, source)
