import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const sourceDirectory = join(repositoryRoot, 'nihondaira-world', 'src')
const fixtureSource = readFileSync(join(sourceDirectory, 'roadFixtures.ts'), 'utf8')
const worldSource = readFileSync(join(sourceDirectory, 'World.tsx'), 'utf8')
const constantsSource = readFileSync(join(sourceDirectory, 'constants.ts'), 'utf8')
const routeSource = readFileSync(join(sourceDirectory, 'route.ts'), 'utf8')

const crosswalkBlock = fixtureSource.match(/export const OBSERVED_PARKWAY_CROSSWALK = \{([\s\S]*?)\} as const/)?.[1]
assert.ok(crosswalkBlock, '山頂交差部の横断歩道フィクスチャがありません')
const readNumber = (name) => {
  const value = Number(crosswalkBlock.match(new RegExp(`${name}: ([\\d.]+)`))?.[1])
  assert.ok(Number.isFinite(value), `横断歩道の${name}が数値ではありません`)
  return value
}
const distanceMeters = readNumber('distanceMeters')
const stripeCount = readNumber('stripeCount')
const stripeCenterSpacingMeters = readNumber('stripeCenterSpacingMeters')
const stripeWidthMeters = readNumber('stripeWidthMeters')
const stripeGapMeters = stripeCenterSpacingMeters - stripeWidthMeters
const totalMarkingWidthMeters = stripeWidthMeters * stripeCount + stripeGapMeters * (stripeCount - 1)

const widthProfileBlock = constantsSource.match(/export const ROAD_WIDTH_PROFILE = \[([\s\S]*?)\] as const/)?.[1] ?? ''
const widthProfile = [...widthProfileBlock.matchAll(/\{ fromDistanceMeters: ([\d.]+), widthMeters: ([\d.]+) \}/g)]
  .map(([, fromDistanceMeters, widthMeters]) => ({ fromDistanceMeters: Number(fromDistanceMeters), widthMeters: Number(widthMeters) }))
const roadWidthAtDistance = (distance) => widthProfile.reduce(
  (width, segment) => distance < segment.fromDistanceMeters ? width : segment.widthMeters,
  widthProfile[0]?.widthMeters ?? Number.NaN,
)
const routeLengthMeters = Number(routeSource.match(/export const ROUTE_LENGTH_METERS = ([\d.]+)/)?.[1])

assert.equal(stripeCount, 5, '横断歩道の白線本数')
assert.equal(stripeWidthMeters, 0.45, '白線幅')
assert.equal(stripeCenterSpacingMeters, 0.9, '白線の中心間隔')
assert.ok(stripeGapMeters >= 0.45 && stripeGapMeters <= 0.9, `白線間隔が警察庁基準の範囲外です: ${stripeGapMeters}m`)
assert.ok(totalMarkingWidthMeters >= 4, `横断歩道の道路方向の幅が4m未満です: ${totalMarkingWidthMeters}m`)
assert.equal(roadWidthAtDistance(distanceMeters), 7, '交差部で使う暫定車道幅')
assert.ok(distanceMeters > 0 && distanceMeters < routeLengthMeters, '横断歩道の駅程がルート範囲外です')
assert.match(fixtureSource, /export const OBSERVED_PAVEMENT_DIRECTION_ARROWS = \[\s*\{ distanceMeters: 6656, side: -1, direction: 1 \},\s*\{ distanceMeters: 6663, side: 1, direction: -1 \},\s*\] as const/)
assert.match(worldSource, /const createObservedCrosswalkGeometry/)
assert.match(worldSource, /getRoadWidthAtDistance\(crosswalk\.distanceMeters\) \/ 2/)
assert.match(worldSource, /<ObservedParkwayCrosswalk points=\{points\} \/>/)
assert.match(worldSource, /<ObservedPavementDirectionArrows points=\{points\} \/>/)

console.log(`交差部近似を検証しました。横断歩道${totalMarkingWidthMeters.toFixed(2)}m、白線間隔${stripeGapMeters.toFixed(2)}m、車道幅${roadWidthAtDistance(distanceMeters)}m、矢印2件。いずれも現地実測値ではありません。`)
