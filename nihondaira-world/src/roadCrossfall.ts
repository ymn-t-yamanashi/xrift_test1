// 道路構造令第24条の舗装道の標準範囲1.5〜2%から採用した暫定の横断勾配。
// 現地の片勾配は未確認。道路中心線の縦断高を維持し、両端へ下げる。
export const ROAD_CROSSFALL = 0.02

export const getRoadCrossfallHeight = (lateralOffsetMeters: number) =>
  0 - Math.abs(lateralOffsetMeters) * ROAD_CROSSFALL
