// 静岡県 VIRTUAL SHIZUOKA 2021 点群を加工。CC BY 4.0。
// scripts/derive-shizuoka-building-roofs.py で再生成する。
export interface ObservedBuildingRoof {
  center: readonly [number, number]; offset: number; slopeX: number; slopeZ: number
}
export const SHIZUOKA_BUILDING_ROOFS: Readonly<Record<number, ObservedBuildingRoof>> = {
  "1000738633844": {
    "center": [
      -22.21,
      -77.9274
    ],
    "offset": 0.053,
    "slopeX": 0.0,
    "slopeZ": 0.0
  },
  "1002103156389": {
    "center": [
      905.7132,
      223.3769
    ],
    "offset": 0.2627,
    "slopeX": 0.15581,
    "slopeZ": -0.04418
  }
}
