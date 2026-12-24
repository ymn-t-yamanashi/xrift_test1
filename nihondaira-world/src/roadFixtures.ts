import { TUNNEL } from './route'
import { JUNCTION_GAP } from './plateauJunctionData'
import { PLATEAU_INTERSECTION_GAP } from './plateauIntersectionData'
import { UPPER_JUNCTION_GAP } from './plateauUpperJunctionData'
import { ROAD_CENSUS_SECTIONS } from './roadCensusData'
import { ROADSIDE_PULLOUT } from './roadsidePulloutData'
import { SUMMIT_VIRTUAL_FENCE_FROM, SUMMIT_VIRTUAL_FENCE_TO } from './summitRoadRange'

// 一般道路向けC種・B種の土中用に見られる4mピッチを仮置き。現地の防護柵形式・支柱間隔は未照合。
export const GUARDRAIL_POST_SPACING_METERS = 4
export const GUARDRAIL_BEAM_SAMPLE_SPACING_METERS = 1
export const GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS = 2
export const GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS = 0.35
// Issue #29の指定に合わせ、仮想柵は路肩を含む道路表面の外端から外側へ2m離して配置する。
export const VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS = 2

export const getGuardrailOffsetFromCenterline = (roadWidthMeters: number, roadEdgeClearanceMeters: number) =>
  roadWidthMeters / 2 + roadEdgeClearanceMeters

// 一般道路向け2山ガードレールの公開寸法を使った外観仮置き。日本平の現地形式・種別は未照合。
export const GUARDRAIL_GEOMETRY = {
  beamHeightMeters: 0.35,
  beamCorrugationDepthMeters: 0.05,
  beamThicknessMeters: 0.0023,
  beamCenterHeightMeters: 0.525,
  postDiameterMeters: 0.1143,
  postHeightMeters: 0.7,
  postSetbackMeters: 0.18,
  postEmbedMeters: 0.35,
  spacerDepthMeters: 0.135,
  spacerHeightMeters: 0.12,
  spacerWidthMeters: 0.16,
  boltRadiusMeters: 0.027,
  boltDepthMeters: 0.018,
  mountVisibleDistanceMeters: 55,
  postVisibleDistanceMeters: 250,
} as const

// 1.2km付近のStreet Viewで見える茶色の防護柵と淡い地衣類状の斑点。区間端は目視推定。
export const OBSERVED_WEATHERED_GUARDRAIL = {
  fromDistanceMeters: 1200,
  toDistanceMeters: 1208,
  side: -1,
} as const

export const isWeatheredGuardrailAt = (distanceMeters: number, side: number) =>
  side === OBSERVED_WEATHERED_GUARDRAIL.side
  && distanceMeters >= OBSERVED_WEATHERED_GUARDRAIL.fromDistanceMeters
  && distanceMeters < OBSERVED_WEATHERED_GUARDRAIL.toDistanceMeters

export const GUARDRAIL_BEAM_PROFILE = Array.from({ length: 9 }, (_, index) => {
  const progress = index / 8
  return {
    depthMeters: GUARDRAIL_GEOMETRY.beamCorrugationDepthMeters * Math.sin(Math.PI * 2 * progress) ** 2,
    heightMeters: (progress - 0.5) * GUARDRAIL_GEOMETRY.beamHeightMeters,
  }
})

// 2026年5月のStreet Viewで確認した3.2km付近の右カーブ。区間長と各設備の駅程は画面からの近似。
// getRouteFrameの法線でside=-1は進行方向左側を示す。
export const OBSERVED_CURVE_FIXTURE = {
  fromDistanceMeters: 3160,
  toDistanceMeters: 3250,
  side: -1,
  retainingWallCourseCount: 3,
  retainingWallCourseHeightMeters: 0.4,
  retainingWallBlockSpacingMeters: 2.04,
  retainingWallBlockLengthMeters: 2.55,
  chevronBoardDistancesMeters: [3172, 3188, 3204, 3220, 3236],
} as const

// 2026年5月のStreet Viewで低いブロック状擁壁が見える3.78km付近の視覚近似。
// 区間・高さ・ブロック寸法は実測値ではなく、路面外端からの離隔も暫定値。
// 4.05km付近の端点・側・寸法は2026年5月Street Viewの見た目と暫定中心線投影から設定。
export const OBSERVED_LOW_RETAINING_WALLS = [
  {
    fromDistanceMeters: 3770,
    toDistanceMeters: 3784,
    side: -1,
    courseCount: 2,
    courseHeightMeters: 0.22,
    blockSpacingMeters: 1.5,
    blockLengthMeters: 1.35,
    centerOffsetFromRoadEdgeMeters: 0.55,
  },
  {
    fromDistanceMeters: 4044,
    toDistanceMeters: 4056,
    side: -1,
    courseCount: 2,
    courseHeightMeters: 0.2,
    blockSpacingMeters: 1.5,
    blockLengthMeters: 1.35,
    centerOffsetFromRoadEdgeMeters: 0.8,
  },
  // 旧歩道橋付近の2026年5月の景観。壁の端・高さは目視推定。
  {
    fromDistanceMeters: 4190,
    toDistanceMeters: 4240,
    side: 1,
    courseCount: 3,
    courseHeightMeters: 0.24,
    blockSpacingMeters: 1.5,
    blockLengthMeters: 1.48,
    centerOffsetFromRoadEdgeMeters: 0.36,
    replacesGuardrail: true,
  },
] as const

// 2026年5月のStreet Viewで擁壁沿いに見える開渠状の排水溝。
// 区間と0.30m幅・0.12m深さは画像からの視覚近似で、現地測量値ではない。
export const OBSERVED_DRAINAGE_CHANNEL = {
  fromDistanceMeters: 3160,
  toDistanceMeters: 3250,
  side: -1,
  widthMeters: 0.3,
  depthMeters: 0.12,
} as const

// 2026年5月の3km付近Street Viewでは進行方向右側の防護柵のみが見える。反対側の途切れ範囲は画角からの概算。
export const OBSERVED_GUARDRAIL_GAP = {
  fromDistanceMeters: 2940,
  toDistanceMeters: 3060,
  side: -1,
} as const

// 2026年5月のStreet Viewから近似したガードレール欠落区間。駅程・左右・区間端は連続測量ではない。
// 2021年の静岡県オルソ画像で見える山頂付近の駐車場入口。端点は目視推定。
export const ROADSIDE_PARKING_ENTRANCE = { from: 6589, to: 6595.5, side: 1 } as const

export const OBSERVED_GUARDRAIL_GAPS = [
  {
    fromDistanceMeters: OBSERVED_GUARDRAIL_GAP.fromDistanceMeters,
    toDistanceMeters: OBSERVED_GUARDRAIL_GAP.toDistanceMeters,
    sides: [OBSERVED_GUARDRAIL_GAP.side],
  },
  {
    fromDistanceMeters: 4180,
    toDistanceMeters: 4240,
    sides: [-1, 1],
  },
  {
    fromDistanceMeters: 5050,
    toDistanceMeters: 5320,
    sides: [1],
  },
  {
    fromDistanceMeters: 5250,
    toDistanceMeters: TUNNEL.fromMeters,
    sides: [-1],
  },
  {
    fromDistanceMeters: TUNNEL.fromMeters,
    toDistanceMeters: TUNNEL.toMeters,
    sides: [-1, 1],
    // トンネル内は仮想柵ではなく、コンクリート側壁の衝突形状で逸脱を防ぐ。
    virtualCollider: false,
  },
  // 0.6〜0.7kmでは進行方向左側に擁壁・植生があり金属柵が見えず、右側には柵が続く。
  {
    fromDistanceMeters: 550,
    toDistanceMeters: 750,
    sides: [-1],
  },
  // 1.0km地点の見える範囲では進行方向右側の路端に金属柵がない。
  {
    fromDistanceMeters: 970,
    toDistanceMeters: 1030,
    sides: [1],
  },
  // 1.3km地点は両側の植生が路端に迫り、金属柵が見えない。
  {
    fromDistanceMeters: 1280,
    toDistanceMeters: 1320,
    sides: [-1, 1],
  },
  // 1.5km地点では進行方向右側に柵が見え、左側には見えない。
  {
    fromDistanceMeters: 1470,
    toDistanceMeters: 1530,
    sides: [-1],
  },
  // 1.7km地点の近景では両側とも金属柵が見えない。
  {
    fromDistanceMeters: 1690,
    toDistanceMeters: 1710,
    sides: [-1, 1],
  },
  // 1.8km地点では両側の路端に金属柵が見えない。
  {
    fromDistanceMeters: 1760,
    toDistanceMeters: 1840,
    sides: [-1, 1],
  },
  // 2.0km地点では左側に柵がなく右側にあり、2.1km地点では左右が入れ替わる。
  {
    fromDistanceMeters: 1910,
    toDistanceMeters: 2030,
    sides: [-1],
  },
  {
    fromDistanceMeters: 2040,
    toDistanceMeters: 2140,
    sides: [1],
  },
  // 6.0km付近は左右とも金属柵が見えず、6.1〜6.3kmは右側に擁壁が続く。
  {
    fromDistanceMeters: 5960,
    toDistanceMeters: 6040,
    sides: [-1, 1],
  },
  {
    fromDistanceMeters: 6040,
    toDistanceMeters: 6380,
    sides: [1],
  },
  // 4.3〜4.9kmの確認視点では左側に実柵が続き、右側は植生斜面で柵が見えない。
  {
    fromDistanceMeters: 4240,
    toDistanceMeters: 4990,
    sides: [1],
  },
  {
    // 交差部の舗装を横切らないよう、両側の仮想柵を舗装外周へ移す。
    fromDistanceMeters: SUMMIT_VIRTUAL_FENCE_FROM,
    toDistanceMeters: SUMMIT_VIRTUAL_FENCE_TO,
    sides: [-1, 1],
  },
  // PLATEAUの進入部。仮想柵は本線を横切らず進入部外周へ移す。
  {
    fromDistanceMeters: JUNCTION_GAP.from,
    toDistanceMeters: JUNCTION_GAP.to,
    sides: [JUNCTION_GAP.side],
    virtualCollider: false,
  },
  {
    // 公開交差部の衝突柵は交差部外周へ移す。
    fromDistanceMeters: PLATEAU_INTERSECTION_GAP.from,
    toDistanceMeters: PLATEAU_INTERSECTION_GAP.to,
    sides: [-1, 1],
    virtualCollider: false,
  },
  {
    // 山頂手前の交差部も衝突柵を公開外形の外周へ移す。
    fromDistanceMeters: UPPER_JUNCTION_GAP.from,
    toDistanceMeters: UPPER_JUNCTION_GAP.to,
    sides: [-1, 1],
    virtualCollider: false,
  },
  {
    fromDistanceMeters: ROADSIDE_PARKING_ENTRANCE.from,
    toDistanceMeters: ROADSIDE_PARKING_ENTRANCE.to,
    sides: [ROADSIDE_PARKING_ENTRANCE.side],
    virtualCollider: false,
  },
  {
    // オルソ画像から推定した路端の張り出し。衝突柵は外周へ移す。
    fromDistanceMeters: ROADSIDE_PULLOUT.from,
    toDistanceMeters: ROADSIDE_PULLOUT.to,
    sides: [ROADSIDE_PULLOUT.side],
    virtualCollider: false,
  },
] as const

// 2026年5月、1.8〜2.2kmで白い破線中央線、2.5kmで橙色実線を確認。駅程と破線間隔は概算。
export const OBSERVED_WHITE_DASHED_CENTERLINE = {
  fromDistanceMeters: 1750,
  toDistanceMeters: 2297,
  dashLengthMeters: 4,
  gapLengthMeters: 6,
  widthMeters: 0.14,
  patternOffsetMeters: 3,
} as const

// 隧道後の5.8〜5.9km付近でも白い破線が見える。区間端は隣接画像からの概算。
export const OBSERVED_ADDITIONAL_WHITE_DASHED_CENTERLINES = [
  {
    fromDistanceMeters: 5760,
    toDistanceMeters: 5970,
    dashLengthMeters: 4,
    gapLengthMeters: 6,
    widthMeters: 0.14,
  },
  // 2021年の県オルソで確認した2.3km付近の白破線。区間端と位相は画像からの概算。
  {
    fromDistanceMeters: 2297,
    toDistanceMeters: 2350,
    dashLengthMeters: 4,
    gapLengthMeters: 6,
    widthMeters: 0.14,
    patternOffsetMeters: 9,
  },
] as const

// 幅の広い路面に文字がある区間。県オルソで中央線を判読できない範囲の概算。
export const OBSERVED_UNMARKED_CENTERLINE = {
  fromDistanceMeters: 2350,
  toDistanceMeters: 2418,
} as const

// 2021年県オルソで白い連続線が見える範囲。樹冠下の接続と横位置は概算。
export const OBSERVED_WHITE_SOLID_CENTERLINES = [
  // 山頂交差部の両側。県オルソから読んだ白線の位置は概算。
  { fromDistanceMeters: 6600, toDistanceMeters: 6627, widthMeters: 0.14, lateralOffsetMeters: 1.8 },
  { fromDistanceMeters: 6658, toDistanceMeters: 6690, widthMeters: 0.14, lateralOffsetMeters: -0.7 },
  // 5.1km付近の白線。樹冠下は前後の位置を補間し、横位置は県オルソから概算する。
  { fromDistanceMeters: 5112, toDistanceMeters: 5114, widthMeters: 0.14, lateralOffsetMeters: 0.5, endLateralOffsetMeters: 0.8 },
  { fromDistanceMeters: 5114, toDistanceMeters: 5122, widthMeters: 0.14, lateralOffsetMeters: 0.8, endLateralOffsetMeters: 0.7 },
  { fromDistanceMeters: 5122, toDistanceMeters: 5128, widthMeters: 0.14, lateralOffsetMeters: 0.7, endLateralOffsetMeters: 0.3 },
  { fromDistanceMeters: 5128, toDistanceMeters: 5135, widthMeters: 0.14, lateralOffsetMeters: 0.3, endLateralOffsetMeters: 0.25 },
  { fromDistanceMeters: 5135, toDistanceMeters: 5143, widthMeters: 0.14, lateralOffsetMeters: 0.25 },
  { fromDistanceMeters: 5143, toDistanceMeters: 5148, widthMeters: 0.14, lateralOffsetMeters: 0.25, endLateralOffsetMeters: 0.5 },
  { fromDistanceMeters: 5148, toDistanceMeters: 5170, widthMeters: 0.14, lateralOffsetMeters: 0.5 },
  { fromDistanceMeters: 5170, toDistanceMeters: 5175, widthMeters: 0.14, lateralOffsetMeters: 0.5, endLateralOffsetMeters: 0.4 },
  { fromDistanceMeters: 5175, toDistanceMeters: 5179, widthMeters: 0.14, lateralOffsetMeters: 0.4, endLateralOffsetMeters: 0.8 },
  { fromDistanceMeters: 5179, toDistanceMeters: 5182, widthMeters: 0.14, lateralOffsetMeters: 0.8, endLateralOffsetMeters: 1.0 },
  { fromDistanceMeters: 5182, toDistanceMeters: 5183, widthMeters: 0.14, lateralOffsetMeters: 1.0, endLateralOffsetMeters: 0.6 },
  { fromDistanceMeters: 5183, toDistanceMeters: 5185, widthMeters: 0.14, lateralOffsetMeters: 0.6, endLateralOffsetMeters: 0.2 },
  { fromDistanceMeters: 5185, toDistanceMeters: 5191, widthMeters: 0.14, lateralOffsetMeters: 0.2, endLateralOffsetMeters: 0.1 },
  { fromDistanceMeters: 5191, toDistanceMeters: 5195, widthMeters: 0.14, lateralOffsetMeters: 0.1, endLateralOffsetMeters: 0.4 },
  // 県オルソ画像で判読した山頂手前の白線。横位置と区間端は画像からの概算。
  { fromDistanceMeters: 6359, toDistanceMeters: 6370, widthMeters: 0.14, lateralOffsetMeters: -1.0, endLateralOffsetMeters: -1.0 },
  { fromDistanceMeters: 6370, toDistanceMeters: 6380, widthMeters: 0.14, lateralOffsetMeters: -1.0, endLateralOffsetMeters: -1.4 },
  { fromDistanceMeters: 6380, toDistanceMeters: 6385, widthMeters: 0.14, lateralOffsetMeters: -1.4, endLateralOffsetMeters: -1.4 },
  { fromDistanceMeters: 6385, toDistanceMeters: 6390, widthMeters: 0.14, lateralOffsetMeters: -1.4, endLateralOffsetMeters: -0.8 },
  { fromDistanceMeters: 6390, toDistanceMeters: 6398, widthMeters: 0.14, lateralOffsetMeters: -0.8, endLateralOffsetMeters: -0.2 },
  { fromDistanceMeters: 6463, toDistanceMeters: 6465, widthMeters: 0.14, lateralOffsetMeters: 0.8, endLateralOffsetMeters: 1.0 },
  { fromDistanceMeters: 6465, toDistanceMeters: 6470, widthMeters: 0.14, lateralOffsetMeters: 1.0, endLateralOffsetMeters: 0.8 },
  { fromDistanceMeters: 6470, toDistanceMeters: 6480, widthMeters: 0.14, lateralOffsetMeters: 0.8, endLateralOffsetMeters: 0.4 },
  { fromDistanceMeters: 6480, toDistanceMeters: 6490, widthMeters: 0.14, lateralOffsetMeters: 0.4, endLateralOffsetMeters: 0.6 },
  { fromDistanceMeters: 6490, toDistanceMeters: 6505, widthMeters: 0.14, lateralOffsetMeters: 0.6, endLateralOffsetMeters: 0.6 },
  { fromDistanceMeters: 6505, toDistanceMeters: 6515, widthMeters: 0.14, lateralOffsetMeters: 0.6, endLateralOffsetMeters: 0.4 },
  { fromDistanceMeters: 6515, toDistanceMeters: 6530, widthMeters: 0.14, lateralOffsetMeters: 0.4, endLateralOffsetMeters: 0.6 },
] as const

// 画像で白い塗装らしい明部を判読できる範囲。摩耗や反射材の可能性があり、位置と幅は推定。
export const OBSERVED_SUMMIT_WHITE_FRAGMENTS = [
  [6398.2, 6401.2, -0.2], [6404.6, 6405, 0], [6408.6, 6409, 0.1],
  [6410.8, 6411.6, 0.2], [6412.8, 6413.4, 0.2], [6413.8, 6415, 0.2],
  [6416, 6417.2, 0.2], [6418.8, 6419.4, 0.2], [6420.6, 6421.2, 0.2],
  [6423, 6423.4, 0.2], [6424.8, 6425.4, 0], [6426.8, 6427.4, -0.1],
  [6434.8, 6437.2, 0], [6441, 6441.6, 0.2], [6449, 6449.4, 0.2],
  [6453, 6453.6, 0.4], [6461, 6462.8, 0.6],
  [6530.2, 6532, 0.6], [6532.8, 6534, 0.6], [6534.8, 6536, 0.8],
  [6536.8, 6540.2, 0.8], [6540.8, 6542, 0.8], [6542.8, 6544, 0.8],
  [6544.8, 6546, 0.8], [6546.8, 6548, 1], [6548.8, 6550, 1],
  [6550.8, 6552, 1], [6552.8, 6553.8, 0.8], [6554.8, 6556, 1],
  [6556.6, 6557.8, 0.9], [6558.6, 6560, 0.8],
] as const

// 断片間にも橙色の中央線は描かない。
export const OBSERVED_FAINT_CENTERLINE_SECTIONS = [
  OBSERVED_UNMARKED_CENTERLINE,
  { fromDistanceMeters: 6398, toDistanceMeters: 6463 },
  { fromDistanceMeters: 6530, toDistanceMeters: 6560 },
  { fromDistanceMeters: 6560, toDistanceMeters: 6600 },
] as const

// 2026年5月のStreet Viewで読めた3.3km付近の道路注意看板。駅程は表示地点からの概算。
export const OBSERVED_ROADSIDE_CAUTION_SIGNS = [
  {
    distanceMeters: 3310,
    side: 1,
    text: ['急カーブ', '速度落とそう'],
  },
  {
    distanceMeters: 4700,
    side: -1,
    text: ['急カーブ', '速度落とそう'],
  },
] as const

// 2026年5月の4.7km付近Street View。40km/h標識と右カーブ警戒標識を同じ側に近似配置する。
export const OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP = {
  distanceMeters: 4700,
  side: -1,
  speedLimitKph: ROAD_CENSUS_SECTIONS[0].speedLimitKph,
} as const

// 2026年5月の4.4km付近で見えた円形40km/h標識。駅程・左右は概算。
export const OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS = [
  {
    distanceMeters: 4400,
    side: -1,
    speedLimitKph: ROAD_CENSUS_SECTIONS[0].speedLimitKph,
  },
] as const

// 2026年5月の6.1km付近で見えた連続カーブ警戒標識。駅程・左右は概算。
export const OBSERVED_ROADSIDE_DOUBLE_BEND_WARNING_SIGN = {
  distanceMeters: 6100,
  side: -1,
} as const

// 2026年5月の2km・3km・3.5km・4.05km・4.4km・6.3km付近Street Viewで読める路面数字。駅程と寸法は概算。
export const OBSERVED_PAVEMENT_NUMBER_MARKINGS = [
  {
    distanceMeters: 2000,
    side: -1,
    lateralOffsetMeters: 0.75,
    widthMeters: 1.35,
    lengthMeters: 2,
    text: '40',
    color: '#d9782f',
  },
  {
    distanceMeters: 3000,
    side: 1,
    lateralOffsetMeters: 0.75,
    widthMeters: 1.35,
    lengthMeters: 2,
    text: '50',
    color: '#d9782f',
  },
  {
    distanceMeters: 3524.8,
    side: -1,
    lateralOffsetMeters: 1.9,
    widthMeters: 1.7,
    lengthMeters: 5.6,
    text: '40',
    color: '#d9782f',
  },
  {
    distanceMeters: 4050,
    side: -1,
    lateralOffsetMeters: 0.75,
    widthMeters: 1.35,
    lengthMeters: 2,
    text: '40',
    color: '#eeeae2',
  },
  {
    distanceMeters: 4407.6,
    side: -1,
    lateralOffsetMeters: 1.2,
    widthMeters: 1.4,
    lengthMeters: 3.2,
    text: '40',
    color: '#d9782f',
  },
  {
    distanceMeters: 6300,
    side: -1,
    lateralOffsetMeters: 0.75,
    widthMeters: 1.35,
    lengthMeters: 2,
    text: '40',
    color: '#d9782f',
  },
] as const

// 3.5km付近Street Viewの赤い斜線状路面表示。枚数・間隔・太さは画像からの概算。
export const OBSERVED_PAVEMENT_DIAGONAL_STRIPES = {
  centerDistanceMeters: 3500,
  count: 3,
  spacingMeters: 6,
  side: 1,
  stripeWidthMeters: 0.55,
  diagonalOffsetMeters: 1.2,
  color: '#c97d7c',
} as const

// 4.7kmと4.9km付近の赤い斜線状路面表示。形状・寸法・駅程はStreet Viewからの概算。
export const OBSERVED_PAVEMENT_WARNING_STRIPES = [
  {
    centerDistanceMeters: 4700,
    count: 3,
    spacingMeters: 8,
    side: -1,
    stripeWidthMeters: 0.3,
    diagonalOffsetMeters: 0.8,
    color: '#bf7772',
  },
  {
    centerDistanceMeters: 4900,
    count: 4,
    spacingMeters: 8,
    side: 1,
    stripeWidthMeters: 0.85,
    diagonalOffsetMeters: 1.25,
    color: '#b96866',
  },
] as const

// 5.9kmと6.2km付近の赤いV字状路面表示。枚数・間隔・寸法・左右は画像からの視覚近似。
export const OBSERVED_PAVEMENT_CHEVRONS = [
  ...[-1, 1].map((side) => ({
    centerDistanceMeters: 5900,
    count: 3,
    spacingMeters: 10,
    side,
    stripeWidthMeters: 0.7,
    depthMeters: 2.8,
    color: '#bd7772',
  })),
  ...[-1, 1].map((side) => ({
    centerDistanceMeters: 6200,
    count: 3,
    spacingMeters: 10,
    side,
    stripeWidthMeters: 0.7,
    depthMeters: 2.8,
    color: '#bd7772',
  })),
] as const

export const OBSERVED_PAVEMENT_DIRECTION_ARROWS = [
  { distanceMeters: 6656, side: -1, direction: 1 },
  { distanceMeters: 6663, side: 1, direction: -1 },
] as const

// 山頂交差部の導流表示。駅程・幅・斜線方向はStreet Viewに合わせた近似で、現地実測値ではない。
export const OBSERVED_JUNCTION_CHANNELIZING_STRIPES = {
  firstDistanceMeters: 6642,
  count: 5,
  spacingMeters: 1.1,
  side: 1,
  innerOffsetMeters: 0.65,
  outerOffsetMeters: 3.35,
  stripeWidthMeters: 0.16,
  diagonalOffsetMeters: 0.48,
} as const

// 山頂交差部の植栽島。形状・寸法・駅程はパノラマからの視覚近似。
export const OBSERVED_JUNCTION_LANDSCAPED_ISLAND = {
  tipDistanceMeters: 6647,
  baseDistanceMeters: 6658,
  side: 1,
  tipOffsetMeters: 4.05,
  baseInnerOffsetMeters: 4.05,
  baseOuterOffsetMeters: 5.6,
  raisedHeightMeters: 0.24,
  shrubs: [
    { distanceMeters: 6650, offsetMeters: 4.2, scale: 0.72 },
    { distanceMeters: 6653, offsetMeters: 4.6, scale: 0.88 },
    { distanceMeters: 6656, offsetMeters: 5.0, scale: 0.7 },
  ],
} as const

// 白い歩行者用柵の配置・寸法はパノラマからの目視近似。
export const OBSERVED_JUNCTION_PEDESTRIAN_FENCE = {
  // 県オルソの交差部東側の縁へ合わせた概算端点。
  boundaryStart: [2509.18109, 547.28104],
  boundaryEnd: [2505.84775, 550.28104],
  postSpacingMeters: 1.25,
  postWidthMeters: 0.09,
  heightMeters: 1.05,
  railThicknessMeters: 0.075,
  railHeightsMeters: [0.42, 0.9],
} as const

// 2026年5月のStreet Viewで確認した施設案内。位置・寸法・向きは目視推定。
export const OBSERVED_THEATRE_MUSEUM_SIGN = {
  distanceMeters: 1203.3,
  side: -1,
  lateralOffsetMeters: 5.4,
  faceYawOffsetRadians: -2.1,
  widthMeters: 3.1,
  heightMeters: 1.45,
  centerHeightMeters: 2.2,
} as const

// 公式意匠を転用しない汎用注意表示。位置・寸法は推定値。
export const OBSERVED_JUNCTION_PEDESTRIAN_SIGN = {
  distanceMeters: 6637,
  side: 1,
  lateralOffsetMeters: 5.15,
  poleHeightMeters: 1.95,
  boardWidthMeters: 0.84,
  boardHeightMeters: 0.62,
  text: '歩行者注意',
} as const

// 2026年5月、34.96446, 138.45078のStreet Viewで確認した黄色い斜線表示。枚数・間隔・幅・駅程は画像からの概算。
export const OBSERVED_YELLOW_PAVEMENT_STRIPES = {
  centerDistanceMeters: 3010,
  count: 5,
  spacingMeters: 3.5,
  side: -1,
  stripeWidthMeters: 0.45,
  diagonalOffsetMeters: 1.1,
  color: '#b5a55f',
} as const

// 2026年5月のStreet Viewで確認した約2.8km地点の急カーブ標識。駅程・左右は画像位置からの概算。
export const OBSERVED_SHARP_CURVE_SIGN = {
  distanceMeters: 2800,
  side: -1,
} as const

// 同じカーブ手前の黄色い斜線表示。枚数・間隔・太さ・範囲は目視画像からの概算。
export const OBSERVED_SHARP_CURVE_HATCHING = {
  centerDistanceMeters: 2800,
  count: 27,
  spacingMeters: 1.5,
  side: -1,
  stripeWidthMeters: 0.62,
  diagonalOffsetMeters: 2.1,
  color: '#c9bb75',
} as const

export const hasObservedRetainingWall = (distanceMeters: number, side: number) =>
  side === OBSERVED_CURVE_FIXTURE.side
  && distanceMeters >= OBSERVED_CURVE_FIXTURE.fromDistanceMeters
  && distanceMeters <= OBSERVED_CURVE_FIXTURE.toDistanceMeters

export const hasGuardrailAt = (distanceMeters: number, side: number) =>
  // 現地で確認した風化した柵は進入部との重なりがあっても維持する。
  isWeatheredGuardrailAt(distanceMeters, side) || (!hasObservedRetainingWall(distanceMeters, side)
  && !OBSERVED_LOW_RETAINING_WALLS.some((wall) => 'replacesGuardrail' in wall && wall.replacesGuardrail
    && side === wall.side && distanceMeters >= wall.fromDistanceMeters && distanceMeters <= wall.toDistanceMeters)
  && !OBSERVED_GUARDRAIL_GAPS.some((gap) => gap.sides.some((gapSide) => gapSide === side)
    && distanceMeters >= gap.fromDistanceMeters
    && distanceMeters <= gap.toDistanceMeters))

export const getGuardrailTerminalPostDistances = (routeLengthMeters: number, side: number) => {
  const candidateDistances = new Set<number>([0, routeLengthMeters])
  for (const gap of OBSERVED_GUARDRAIL_GAPS) {
    if (!gap.sides.some((gapSide) => gapSide === side)) continue
    candidateDistances.add(gap.fromDistanceMeters)
    candidateDistances.add(gap.toDistanceMeters)
  }
  if (side === OBSERVED_WEATHERED_GUARDRAIL.side) {
    candidateDistances.add(OBSERVED_WEATHERED_GUARDRAIL.fromDistanceMeters)
    candidateDistances.add(OBSERVED_WEATHERED_GUARDRAIL.toDistanceMeters)
  }
  if (side === OBSERVED_CURVE_FIXTURE.side) {
    candidateDistances.add(OBSERVED_CURVE_FIXTURE.fromDistanceMeters)
    candidateDistances.add(OBSERVED_CURVE_FIXTURE.toDistanceMeters)
  }
  for (const wall of OBSERVED_LOW_RETAINING_WALLS) {
    if ('replacesGuardrail' in wall && wall.replacesGuardrail && wall.side === side) {
      candidateDistances.add(wall.fromDistanceMeters)
      candidateDistances.add(wall.toDistanceMeters)
    }
  }

  return [...candidateDistances]
    .filter((distanceMeters) => distanceMeters >= 0 && distanceMeters <= routeLengthMeters)
    .filter((distanceMeters) => {
      const guardrailBefore = distanceMeters > 0 && hasGuardrailAt(distanceMeters - 0.01, side)
      const guardrailAfter = distanceMeters < routeLengthMeters && hasGuardrailAt(distanceMeters + 0.01, side)
      return guardrailBefore !== guardrailAfter
    })
    .sort((left, right) => left - right)
}

// 実物の柵がない区間は見た目だけ開け、コース逸脱防止の見えない衝突柵を残す。
export const hasVirtualGuardrailAt = (distanceMeters: number, side: number) =>
  !(distanceMeters >= PLATEAU_INTERSECTION_GAP.from && distanceMeters <= PLATEAU_INTERSECTION_GAP.to)
  && !(distanceMeters >= UPPER_JUNCTION_GAP.from && distanceMeters <= UPPER_JUNCTION_GAP.to)
  && !(side === ROADSIDE_PARKING_ENTRANCE.side && distanceMeters >= ROADSIDE_PARKING_ENTRANCE.from
    && distanceMeters <= ROADSIDE_PARKING_ENTRANCE.to)
  && OBSERVED_GUARDRAIL_GAPS.some((gap) => !('virtualCollider' in gap && gap.virtualCollider === false)
    && gap.sides.some((gapSide) => gapSide === side)
    && distanceMeters >= gap.fromDistanceMeters
    && distanceMeters <= gap.toDistanceMeters)
  && !hasObservedRetainingWall(distanceMeters, side)

export const hasGuardrailCollisionAt = (distanceMeters: number, side: number) =>
  hasGuardrailAt(distanceMeters, side) || hasVirtualGuardrailAt(distanceMeters, side)

export const getGuardrailPostDistances = (routeLengthMeters: number) => {
  if (!Number.isFinite(routeLengthMeters) || routeLengthMeters <= 0) {
    throw new RangeError('ガードレールの対象区間長は正の有限値が必要です')
  }

  const distances: number[] = []
  for (let distanceMeters = GUARDRAIL_POST_SPACING_METERS; distanceMeters < routeLengthMeters; distanceMeters += GUARDRAIL_POST_SPACING_METERS) {
    distances.push(distanceMeters)
  }
  return distances
}

// 4.6km付近のStreet Viewに見える矢印板と丸い反射板。位置・寸法は目視推定。
export const OBSERVED_RAIL_DELINEATORS = {
  side: -1,
  boardDistanceMeters: 4602,
  reflectorDistancesMeters: [4588, 4596, 4604, 4612],
  boardOffsetFromRoadEdgeMeters: 0.85,
  reflectorHeightMeters: 0.89,
  reflectorRadiusMeters: 0.065,
} as const

// 1.2km付近で山頂方向の上方に見える舞台芸術公園の案内。寸法・駅程は目視推定。
export const OBSERVED_PERFORMING_ARTS_PARK_SIGN = {
  distanceMeters: 1225,
  side: -1,
  poleOffsetMeters: 5.4,
  boardOffsetMeters: 1.2,
  boardWidthMeters: 3.1,
  boardHeightMeters: 0.82,
  boardCenterHeightMeters: 5.25,
} as const
