import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const route = await readFile(new URL('../nihondaira-world/src/route.ts', import.meta.url), 'utf8')
const centerline = route.split('export const ROAD_CENTERLINE_POINTS:')[1].split('] as const')[0]
const number = '(-?[\\d.]+)'
const rows = [...centerline.matchAll(new RegExp(
  `distanceMeters: ${number}, x: ${number}, y: ${number}, z: ${number}`, 'g',
))]
const alignment = rows.map(([, distance, x, , z]) => `${distance}|${x}|${z}\n`).join('')
assert.equal(createHash('sha256').update(alignment).digest('hex'),
  '5e5fc187fd0bc0a68300ade9cbed5ea007116a9c1daefc473a6f73dc7b11ca05',
  '中心線が変更されています。公開標高を再取得してください')

const csv = await readFile(new URL('../docs/data/shizuoka-ground-profile.csv', import.meta.url), 'utf8')
const lines = csv.trim().split('\n')
assert.equal(lines.shift(), 'distance_m,ground_elevation_m')
const samples = lines.map((line) => line.split(',').map(Number))
assert.equal(samples.length, 700)
assert.equal(samples[0][0], 0)
assert.equal(samples.at(-1)[0], 6985.531)
const roadHeights = new Map(rows.map(([, distance, , height]) => [Number(distance), Number(height)]))
const differences = []
for (const [index, [distance, ground]] of samples.entries()) {
  assert.ok(Number.isFinite(ground) && ground > 0 && ground < 400)
  assert.ok(index === 699 || distance === index * 10)
  assert.ok(roadHeights.has(distance))
  if (distance < 5678.084 || distance > 5753.084) {
    differences.push(ground - samples[0][1] - roadHeights.get(distance))
  }
}
assert.equal(differences.length, 692)
const meanAbsoluteDifference = differences.reduce((sum, value) => sum + Math.abs(value), 0) / differences.length
assert.ok(meanAbsoluteDifference < 6, '推定縦断と公開地表の差が増えています')
console.log(`静岡県公開標高の照合成功: ${samples.length}地点 / トンネル除外の平均絶対差${meanAbsoluteDifference.toFixed(2)}m`)
