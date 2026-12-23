import { writeFile, readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
import { fitRoadCrossfallProfile, readCrossfallSamples, refineUpdatedRoadCrossfall } from './road-crossfall-fit.mjs'

// 公開地表の左右差と道路の曲率から片勾配を推定する。路面測量値ではない。
const bundle = await build({ stdin: {
  contents: "export * from './roadGeometry'; export { getShizuokaRoadsideGroundHeight } from './shizuokaTerrain'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const smooth = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t) }
const sample = (s) => {
  const a = d.getRoadRenderPointAtDistance(Math.max(0, s - 15))
  const p = d.getRoadRenderPointAtDistance(s)
  const b = d.getRoadRenderPointAtDistance(Math.min(6985.531, s + 15))
  const ax = p.x - a.x, az = p.z - a.z, bx = b.x - p.x, bz = b.z - p.z
  const curvature = (ax * bz - az * bx) / ((Math.hypot(ax, az) * Math.hypot(bx, bz) || 1) * 15)
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
  const nx = -(b.z - a.z) / length, nz = (b.x - a.x) / length
  const left = d.getShizuokaRoadsideGroundHeight(p.x + nx * 2, p.z + nz * 2)
  const right = d.getShizuokaRoadsideGroundHeight(p.x - nx * 2, p.z - nz * 2)
  return { s, curvature, slope: left === null || right === null ? null : (left - right) / 4 }
}
const stations = Array.from({ length: 699 }, (_, i) => sample(i * 10))
const rounded = (x) => Number(x.toFixed(6))
const profile = stations.map(({ s }, i) => {
  // 隧道の地表は路面を表さない。端部と隧道前後は従来の両勾配へ戻す。
  let sum = 0, k = 0, slope = 0
  for (let j = Math.max(0, i - 6); j <= Math.min(stations.length - 1, i + 6); j++) {
    const row = stations[j]
    if (row.slope === null || (row.s >= 5650 && row.s <= 5780)) continue
    const weight = Math.exp(-0.5 * ((j - i) / 2) ** 2)
    sum += weight; k += weight * row.curvature; slope += weight * row.slope
  }
  if (sum) { k /= sum; slope /= sum }
  const tunnelFade = s < 5650 ? smooth((5650 - s) / 40) : s > 5780 ? smooth((s - 5780) / 40) : 0
  const endFade = Math.min(smooth(s / 30), smooth((6985.531 - s) / 30))
  const blend = sum ? smooth((Math.abs(k) - 0.002) / 0.010)
    * smooth((-Math.sign(k) * slope - 0.008) / 0.025) * tunnelFade * endFade : 0
  const bank = Math.max(-0.08, Math.min(0.08, slope)) * blend
  return [s, rounded(0.02 * (1 - blend)), rounded(bank)]
})
profile.push([6985.531, 0.02, 0])
if (process.argv.includes('--baseline')) {
  process.stdout.write(JSON.stringify(profile))
  process.exit(0)
}
const samples = readCrossfallSamples(await readFile(new URL('../docs/data/shizuoka-road-crossfall-samples.csv', import.meta.url), 'utf8'))
const refined = refineUpdatedRoadCrossfall(fitRoadCrossfallProfile(profile, samples), samples)
const output = '// 静岡県 VIRTUAL SHIZUOKA 公開地表と道路曲率から推定した横断勾配。\n'
  + '// LP地表の左右差で補正。距離、両勾配係数、符号付き片勾配。\n'
  + '// scripts/derive-road-crossfall.mjs で生成。\n'
  + 'export const ROAD_CROSSFALL_PROFILE: readonly (readonly [number, number, number])[] = [\n'
  + refined.map((row) => '  [' + row.join(', ') + '],\n').join('') + ']\n'
const path = new URL('../nihondaira-world/src/roadCrossfallData.ts', import.meta.url)
if (process.argv.includes('--check')) {
  if (await readFile(path, 'utf8') !== output) throw Error('横断勾配の生成結果が一致しません')
} else await writeFile(path, output)
console.log(`横断勾配 ${profile.length}断面`)
