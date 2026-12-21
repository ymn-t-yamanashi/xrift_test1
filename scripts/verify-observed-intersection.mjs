import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readRoadWidthProfile } from './read-road-width-profile.mjs'

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const sourceDirectory = join(repositoryRoot, 'nihondaira-world', 'src')
const fixtureSource = readFileSync(join(sourceDirectory, 'roadFixtures.ts'), 'utf8')
const worldSource = readFileSync(join(sourceDirectory, 'World.tsx'), 'utf8')
const constantsSource = readFileSync(join(sourceDirectory, 'constants.ts'), 'utf8')
const routeSource = readFileSync(join(sourceDirectory, 'route.ts'), 'utf8')

const widthProfile = readRoadWidthProfile(constantsSource).map(({ distance, width }) =>
  ({ fromDistanceMeters: distance, widthMeters: width }))
const roadWidthAtDistance = (distance) => widthProfile.reduce(
  (width, segment) => distance < segment.fromDistanceMeters ? width : segment.widthMeters,
  widthProfile[0]?.widthMeters ?? Number.NaN,
)
const routeLengthMeters = Number(routeSource.match(/export const ROUTE_LENGTH_METERS = ([\d.]+)/)?.[1])
const roadShoulderPerSideMeters = Number(constantsSource.match(/export const ROAD_SHOULDER_WIDTH_PER_SIDE_METERS = ([\d.]+)/)?.[1])

assert.ok(Number.isFinite(roadShoulderPerSideMeters), '暫定路肩幅が数値ではありません')
assert.ok(Number.isFinite(routeLengthMeters))
assert.match(fixtureSource, /export const OBSERVED_PAVEMENT_DIRECTION_ARROWS = \[\s*\{ distanceMeters: 6656, side: -1, direction: 1 \},\s*\{ distanceMeters: 6663, side: 1, direction: -1 \},\s*\] as const/)
assert.match(worldSource, /createSummitCrosswalkGeometry\(points\)/)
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
assert.match(fixtureSource, /fromDistanceMeters: SUMMIT_VIRTUAL_FENCE_FROM,\s*toDistanceMeters: SUMMIT_VIRTUAL_FENCE_TO,\s*sides: \[-1, 1\]/)
assert.match(fixtureSource, /export const OBSERVED_JUNCTION_PEDESTRIAN_FENCE = \{[\s\S]*?boundaryStart: \[[\d.]+, [\d.]+\],[\s\S]*?boundaryEnd: \[[\d.]+, [\d.]+\],[\s\S]*?\} as const/)
assert.match(fixtureSource, /export const OBSERVED_JUNCTION_PEDESTRIAN_SIGN = \{[\s\S]*?text: '歩行者注意'/)
assert.match(worldSource, /const createObservedJunctionChannelizingGeometry/)
assert.match(worldSource, /const createObservedJunctionIslandGeometry/)
assert.match(worldSource, /<ObservedJunctionChannelizing points=\{points\} \/>/)
assert.match(worldSource, /<ObservedJunctionLandscapedIsland points=\{points\} \/>/)
assert.match(worldSource, /const ObservedJunctionPedestrianDetails/)
assert.match(worldSource, /<ObservedJunctionPedestrianDetails points=\{points\} \/>/)

console.log(`交差部近似を検証しました。横断歩道は専用検証、導流斜線${channelCount}本、植栽島${(islandBaseDistance - islandTipDistance).toFixed(1)}m、歩行者柵・汎用注意表示あり、仮想柵余裕${(virtualGuardrailOffset - islandOuterOffset).toFixed(2)}m。駅程・寸法は現地実測値ではありません。`)
