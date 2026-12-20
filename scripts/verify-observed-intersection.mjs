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
const roadShoulderPerSideMeters = Number(constantsSource.match(/export const ROAD_SHOULDER_WIDTH_PER_SIDE_METERS = ([\d.]+)/)?.[1])

assert.equal(stripeCount, 5, '横断歩道の白線本数')
assert.equal(stripeWidthMeters, 0.45, '白線幅')
assert.equal(stripeCenterSpacingMeters, 0.9, '白線の中心間隔')
assert.ok(stripeGapMeters >= 0.45 && stripeGapMeters <= 0.9, `白線間隔が警察庁基準の範囲外です: ${stripeGapMeters}m`)
assert.ok(totalMarkingWidthMeters >= 4, `横断歩道の道路方向の幅が4m未満です: ${totalMarkingWidthMeters}m`)
assert.equal(roadWidthAtDistance(distanceMeters), 7, '交差部で使う暫定車道幅')
assert.ok(Number.isFinite(roadShoulderPerSideMeters), '暫定路肩幅が数値ではありません')
assert.ok(distanceMeters > 0 && distanceMeters < routeLengthMeters, '横断歩道の駅程がルート範囲外です')
assert.match(fixtureSource, /export const OBSERVED_PAVEMENT_DIRECTION_ARROWS = \[\s*\{ distanceMeters: 6656, side: -1, direction: 1 \},\s*\{ distanceMeters: 6663, side: 1, direction: -1 \},\s*\] as const/)
assert.match(worldSource, /const createObservedCrosswalkGeometry/)
assert.match(worldSource, /getRoadWidthAtDistance\(crosswalk\.distanceMeters\) \/ 2/)
assert.match(worldSource, /<ObservedParkwayCrosswalk points=\{points\} \/>/)
assert.match(worldSource, /<ObservedPavementDirectionArrows points=\{points\} \/>/)

const channelizingBlock = fixtureSource.match(/export const OBSERVED_JUNCTION_CHANNELIZING_STRIPES = \{([\s\S]*?)\} as const/)?.[1]
assert.ok(channelizingBlock, '山頂交差部の導流帯フィクスチャがありません')
const readChannelNumber = (name) => {
  const value = Number(channelizingBlock.match(new RegExp(`${name}: ([\\d.]+)`))?.[1])
  assert.ok(Number.isFinite(value), `導流帯の${name}が数値ではありません`)
  return value
}
const channelCount = readChannelNumber('count')
const channelFirstDistance = readChannelNumber('firstDistanceMeters')
const channelSpacing = readChannelNumber('spacingMeters')
const channelOuterOffset = readChannelNumber('outerOffsetMeters')
assert.equal(channelCount, 5, '交差部の暫定導流帯本数')
assert.ok(channelFirstDistance + (channelCount - 1) * channelSpacing < 6647, '導流帯が植栽島の先端を越えています')
assert.ok(channelOuterOffset < roadWidthAtDistance(6644) / 2, '導流帯が暫定車道幅の外に出ています')

const islandBlock = fixtureSource.match(/export const OBSERVED_JUNCTION_LANDSCAPED_ISLAND = \{([\s\S]*?)\n\} as const/)?.[1]
assert.ok(islandBlock, '山頂交差部の植栽島フィクスチャがありません')
const readIslandNumber = (name) => {
  const value = Number(islandBlock.match(new RegExp(`${name}: ([\\d.]+)`))?.[1])
  assert.ok(Number.isFinite(value), `植栽島の${name}が数値ではありません`)
  return value
}
const islandTipDistance = readIslandNumber('tipDistanceMeters')
const islandBaseDistance = readIslandNumber('baseDistanceMeters')
const islandOuterOffset = readIslandNumber('baseOuterOffsetMeters')
const islandHeight = readIslandNumber('raisedHeightMeters')
assert.ok(islandTipDistance < islandBaseDistance, '植栽島の頂点と底辺の駅程順が不正です')
assert.ok(islandHeight > 0 && islandHeight <= 0.4, '植栽島の暫定高さが範囲外です')
const virtualGuardrailOffset = roadWidthAtDistance(islandBaseDistance) / 2 + roadShoulderPerSideMeters + 2
assert.ok(islandOuterOffset < virtualGuardrailOffset, '植栽島が2m外側の仮想柵に重なります')
assert.match(fixtureSource, /fromDistanceMeters: 6634,\s*toDistanceMeters: 6662,\s*sides: \[1\]/)
assert.match(fixtureSource, /export const OBSERVED_JUNCTION_PEDESTRIAN_FENCE = \{[\s\S]*?fromDistanceMeters: 6634,[\s\S]*?toDistanceMeters: 6642,[\s\S]*?\} as const/)
assert.match(fixtureSource, /export const OBSERVED_JUNCTION_PEDESTRIAN_SIGN = \{[\s\S]*?text: '歩行者注意'/)
assert.match(worldSource, /const createObservedJunctionChannelizingGeometry/)
assert.match(worldSource, /const createObservedJunctionIslandGeometry/)
assert.match(worldSource, /<ObservedJunctionChannelizing points=\{points\} \/>/)
assert.match(worldSource, /<ObservedJunctionLandscapedIsland points=\{points\} \/>/)
assert.match(worldSource, /const ObservedJunctionPedestrianDetails/)
assert.match(worldSource, /<ObservedJunctionPedestrianDetails points=\{points\} \/>/)

console.log(`交差部近似を検証しました。横断歩道${totalMarkingWidthMeters.toFixed(2)}m、白線間隔${stripeGapMeters.toFixed(2)}m、導流斜線${channelCount}本、植栽島${(islandBaseDistance - islandTipDistance).toFixed(1)}m、歩行者柵・汎用注意表示あり、仮想柵余裕${(virtualGuardrailOffset - islandOuterOffset).toFixed(2)}m。駅程・寸法は現地実測値ではありません。`)
