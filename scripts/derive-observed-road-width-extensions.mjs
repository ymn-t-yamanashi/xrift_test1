import { readFile, writeFile } from 'node:fs/promises'

const input = new URL('../docs/data/shizuoka-ortho-road-edge-extensions.csv', import.meta.url)
const output = new URL('../nihondaira-world/src/observedRoadWidthExtensions.ts', import.meta.url)
const rows = (await readFile(input, 'utf8')).trim().split('\n').slice(1).map(line => line.split(',').map(Number))
const ranges = [[4160, 4175, 4205, 4220], [5805, 5820, 5855, 5870], [6470, 6480, 6505, 6520]]
const sections = ranges.map(([from, first, last, to]) => {
  const samples = rows.filter(([s]) => s >= first && s <= last)
  if (samples.length !== (last - first) / 5 + 1) throw new Error('白線候補が不足しています')
  const knots = [[from, null]]
  for (const [station] of samples) {
    let sum = 0, weight = 0
    for (const [s, negative, positive, score] of samples) {
      const w = Math.min(score, 90) * Math.exp(-0.5 * ((s - station) / 6) ** 2)
      sum += w * (negative + positive); weight += w
    }
    knots.push([station, Number((sum / weight).toFixed(1))])
  }
  knots.push([to, null])
  return knots
})
const source = `// 県オルソ画像の追加白線候補を前後6mの加重平均で平滑化した間隔。
// scripts/derive-observed-road-width-extensions.mjs で生成する。
export const OBSERVED_ROAD_WIDTH_EXTENSIONS: readonly (readonly (readonly [number, number | null])[])[] = [
${sections.map(s => '  [\n' + s.map(([at, span]) => `    [${at}, ${span === null ? 'null' : span}],`).join('\n') + '\n  ],').join('\n')}
]
`
if (process.argv.includes('--check')) {
  if (await readFile(output, 'utf8') !== source) throw new Error('追加道路幅の生成結果が一致しません')
} else await writeFile(output, source)
