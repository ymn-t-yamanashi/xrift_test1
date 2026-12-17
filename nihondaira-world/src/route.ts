/**
 * 静岡側の代表区間用道路中心線。
 *
 * 1ワールド単位を1mとして、OSRMの暫定経路を100m間隔のキロポスト用アンカーと
 * 20m間隔の道路メッシュ用中心線へ再サンプリングした。
 * xは始点から東、zは始点から北を正とする地理座標を、ワールド上の進行方向に
 * 合わせて北を負へ反転している。yは国土地理院DEM5Aのサンプル標高を始点基準
 * にした暫定値で、データ利用条件が確定するまでは公開測量データとして扱わない。
 */
export interface RouteWorldPoint {
  x: number
  y: number
  z: number
}

export interface RoutePoint extends RouteWorldPoint {
  distanceMeters: number
  latitude: number
  longitude: number
  elevationMeters: number
}

export const ROUTE_POINTS: readonly RoutePoint[] = [
  { distanceMeters: 0, latitude: 34.967033, longitude: 138.447891, x: 0, y: 0, z: 0, elevationMeters: 203.00 },
  { distanceMeters: 100, latitude: 34.9661392, longitude: 138.4479162, x: 2.3, y: 0.99, z: 99.49, elevationMeters: 203.99 },
  { distanceMeters: 200, latitude: 34.9652461, longitude: 138.4478367, x: -4.95, y: -0.22, z: 198.91, elevationMeters: 202.78 },
  { distanceMeters: 300, latitude: 34.9647642, longitude: 138.448687, x: 72.62, y: -1.6, z: 252.56, elevationMeters: 201.4 },
  { distanceMeters: 400, latitude: 34.9641405, longitude: 138.4494425, x: 141.53, y: -8.1, z: 321.99, elevationMeters: 194.9 },
  { distanceMeters: 500, latitude: 34.9643349, longitude: 138.4504766, x: 235.88, y: -16.68, z: 300.35, elevationMeters: 186.32 },
  { distanceMeters: 600, latitude: 34.9648546, longitude: 138.4513413, x: 314.75, y: -17.49, z: 242.5, elevationMeters: 185.51 },
  { distanceMeters: 700, latitude: 34.9657379, longitude: 138.4513482, x: 315.38, y: -13.05, z: 144.17, elevationMeters: 189.95 },
  { distanceMeters: 800, latitude: 34.9661847, longitude: 138.4519788, x: 372.91, y: -14.63, z: 94.44, elevationMeters: 188.37 },
  { distanceMeters: 900, latitude: 34.9657551, longitude: 138.4529313, x: 459.8, y: -22.01, z: 142.26, elevationMeters: 180.99 },
  { distanceMeters: 1000, latitude: 34.9663437, longitude: 138.4534748, x: 509.38, y: -19.02, z: 76.73, elevationMeters: 183.98 },
  { distanceMeters: 1100, latitude: 34.9669897, longitude: 138.4527231, x: 440.81, y: -11.5, z: 4.82, elevationMeters: 191.5 },
  { distanceMeters: 1200, latitude: 34.9677203, longitude: 138.452623, x: 431.68, y: -3.73, z: -76.51, elevationMeters: 199.27 },
  { distanceMeters: 1300, latitude: 34.9682171, longitude: 138.4535118, x: 512.75, y: 4.08, z: -131.81, elevationMeters: 207.08 },
  { distanceMeters: 1400, latitude: 34.9690612, longitude: 138.4538666, x: 545.12, y: 10.29, z: -225.78, elevationMeters: 213.29 },
  { distanceMeters: 1500, latitude: 34.9688451, longitude: 138.454724, x: 623.34, y: 6.25, z: -201.73, elevationMeters: 209.25 },
  { distanceMeters: 1600, latitude: 34.968443, longitude: 138.455644, x: 707.26, y: -0.25, z: -156.97, elevationMeters: 202.75 },
  { distanceMeters: 1700, latitude: 34.9681381, longitude: 138.4566541, x: 799.41, y: -7.57, z: -123.01, elevationMeters: 195.43 },
  { distanceMeters: 1800, latitude: 34.9675578, longitude: 138.4574875, x: 875.44, y: -13.14, z: -58.42, elevationMeters: 189.86 },
  { distanceMeters: 1900, latitude: 34.9678362, longitude: 138.4583831, x: 957.14, y: -11.53, z: -89.41, elevationMeters: 191.47 },
  { distanceMeters: 2000, latitude: 34.9687229, longitude: 138.4583426, x: 953.44, y: -5.14, z: -188.12, elevationMeters: 197.86 },
  { distanceMeters: 2100, latitude: 34.9693037, longitude: 138.457523, x: 878.68, y: 0.72, z: -252.77, elevationMeters: 203.72 },
  { distanceMeters: 2200, latitude: 34.9698813, longitude: 138.4576935, x: 894.23, y: -0.11, z: -317.07, elevationMeters: 202.89 },
  { distanceMeters: 2300, latitude: 34.9696932, longitude: 138.4587599, x: 991.51, y: -5.16, z: -296.13, elevationMeters: 197.84 },
] as const

export interface RoadPoint extends RouteWorldPoint {
  distanceMeters: number
}

/** OSRM元形状を20m間隔へ高密度化した道路メッシュ用中心線。 */
export const ROAD_CENTERLINE_POINTS: readonly RoadPoint[] = [
  { distanceMeters: 0, x: 0, y: 0, z: 0 },
  { distanceMeters: 20, x: 2.71, y: 0.2, z: 19.81 },
  { distanceMeters: 40, x: 5.16, y: 0.4, z: 39.66 },
  { distanceMeters: 60, x: 5.61, y: 0.59, z: 59.64 },
  { distanceMeters: 80, x: 4.46, y: 0.79, z: 79.61 },
  { distanceMeters: 100, x: 2.3, y: 0.99, z: 99.49 },
  { distanceMeters: 120, x: 0.13, y: 0.75, z: 119.37 },
  { distanceMeters: 140, x: -2.04, y: 0.51, z: 139.26 },
  { distanceMeters: 160, x: -4.22, y: 0.26, z: 159.14 },
  { distanceMeters: 180, x: -5.89, y: 0.02, z: 179.07 },
  { distanceMeters: 200, x: -4.95, y: -0.22, z: 198.91 },
  { distanceMeters: 220, x: 2.36, y: -0.5, z: 217.36 },
  { distanceMeters: 240, x: 17.33, y: -0.77, z: 230.36 },
  { distanceMeters: 260, x: 35.61, y: -1.05, z: 238.22 },
  { distanceMeters: 280, x: 54.74, y: -1.32, z: 243.93 },
  { distanceMeters: 300, x: 72.62, y: -1.6, z: 252.56 },
  { distanceMeters: 320, x: 86.3, y: -2.9, z: 267.05 },
  { distanceMeters: 340, x: 97.2, y: -4.2, z: 283.83 },
  { distanceMeters: 360, x: 108.6, y: -5.5, z: 300.25 },
  { distanceMeters: 380, x: 123.55, y: -6.8, z: 313.5 },
  { distanceMeters: 400, x: 141.53, y: -8.1, z: 321.99 },
  { distanceMeters: 420, x: 161.11, y: -9.82, z: 325.49 },
  { distanceMeters: 440, x: 180.97, y: -11.53, z: 323.97 },
  { distanceMeters: 460, x: 199.75, y: -13.25, z: 317.37 },
  { distanceMeters: 480, x: 217.95, y: -14.96, z: 309.17 },
  { distanceMeters: 500, x: 235.88, y: -16.68, z: 300.35 },
  { distanceMeters: 520, x: 253.85, y: -16.84, z: 291.52 },
  { distanceMeters: 540, x: 271.8, y: -17, z: 282.63 },
  { distanceMeters: 560, x: 288.88, y: -17.17, z: 272.3 },
  { distanceMeters: 580, x: 303.99, y: -17.33, z: 259.26 },
  { distanceMeters: 600, x: 314.75, y: -17.49, z: 242.5 },
  { distanceMeters: 620, x: 321.05, y: -16.6, z: 223.64 },
  { distanceMeters: 640, x: 321.58, y: -15.71, z: 203.76 },
  { distanceMeters: 660, x: 320.11, y: -14.83, z: 183.84 },
  { distanceMeters: 680, x: 317.65, y: -13.94, z: 164.02 },
  { distanceMeters: 700, x: 315.38, y: -13.05, z: 144.17 },
  { distanceMeters: 720, x: 314.92, y: -13.37, z: 123.99 },
  { distanceMeters: 740, x: 320.57, y: -13.68, z: 104.91 },
  { distanceMeters: 760, x: 335.57, y: -14, z: 92.05 },
  { distanceMeters: 780, x: 354.4, y: -14.31, z: 87.76 },
  { distanceMeters: 800, x: 372.91, y: -14.63, z: 94.44 },
  { distanceMeters: 820, x: 389.91, y: -16.11, z: 104.99 },
  { distanceMeters: 840, x: 406.66, y: -17.58, z: 115.96 },
  { distanceMeters: 860, x: 423.46, y: -19.06, z: 126.85 },
  { distanceMeters: 880, x: 440.72, y: -20.53, z: 136.93 },
  { distanceMeters: 900, x: 459.8, y: -22.01, z: 142.26 },
  { distanceMeters: 920, x: 479.83, y: -21.41, z: 140.71 },
  { distanceMeters: 940, x: 496.9, y: -20.81, z: 130.73 },
  { distanceMeters: 960, x: 509.03, y: -20.22, z: 115.02 },
  { distanceMeters: 980, x: 513.56, y: -19.62, z: 95.86 },
  { distanceMeters: 1000, x: 509.38, y: -19.02, z: 76.73 },
  { distanceMeters: 1020, x: 498.7, y: -17.52, z: 59.89 },
  { distanceMeters: 1040, x: 484.33, y: -16.01, z: 46.01 },
  { distanceMeters: 1060, x: 469.82, y: -14.51, z: 32.28 },
  { distanceMeters: 1080, x: 455.32, y: -13, z: 18.55 },
  { distanceMeters: 1100, x: 440.81, y: -11.5, z: 4.82 },
  { distanceMeters: 1120, x: 426.06, y: -9.95, z: -9.2 },
  { distanceMeters: 1140, x: 414.12, y: -8.39, z: -25.35 },
  { distanceMeters: 1160, x: 410.37, y: -6.84, z: -44.99 },
  { distanceMeters: 1180, x: 417.6, y: -5.28, z: -63.05 },
  { distanceMeters: 1200, x: 431.68, y: -3.73, z: -76.51 },
  { distanceMeters: 1220, x: 449.69, y: -2.17, z: -85.33 },
  { distanceMeters: 1240, x: 467.67, y: -0.61, z: -94.21 },
  { distanceMeters: 1260, x: 485.46, y: 0.96, z: -103.44 },
  { distanceMeters: 1280, x: 501.26, y: 2.52, z: -115.59 },
  { distanceMeters: 1300, x: 512.75, y: 4.08, z: -131.81 },
  { distanceMeters: 1320, x: 519.21, y: 5.32, z: -150.71 },
  { distanceMeters: 1340, x: 524.37, y: 6.56, z: -170.06 },
  { distanceMeters: 1360, x: 529.54, y: 7.81, z: -189.42 },
  { distanceMeters: 1380, x: 535.08, y: 9.05, z: -208.65 },
  { distanceMeters: 1400, x: 545.12, y: 10.29, z: -225.78 },
  { distanceMeters: 1420, x: 561.16, y: 9.48, z: -237.85 },
  { distanceMeters: 1440, x: 580.98, y: 8.67, z: -239.96 },
  { distanceMeters: 1460, x: 599, y: 7.87, z: -232.32 },
  { distanceMeters: 1480, x: 612.43, y: 7.06, z: -218.03 },
  { distanceMeters: 1500, x: 623.34, y: 6.25, z: -201.73 },
  { distanceMeters: 1520, x: 634.75, y: 4.95, z: -185.22 },
  { distanceMeters: 1540, x: 649.93, y: 3.65, z: -172.26 },
  { distanceMeters: 1560, x: 668.24, y: 2.35, z: -164.5 },
  { distanceMeters: 1580, x: 687.62, y: 1.05, z: -160.09 },
  { distanceMeters: 1600, x: 707.26, y: -0.25, z: -156.97 },
  { distanceMeters: 1620, x: 727.13, y: -1.71, z: -154.26 },
  { distanceMeters: 1640, x: 746.8, y: -3.18, z: -150.48 },
  { distanceMeters: 1660, x: 765.75, y: -4.64, z: -144.14 },
  { distanceMeters: 1680, x: 783.32, y: -6.11, z: -134.79 },
  { distanceMeters: 1700, x: 799.41, y: -7.57, z: -123.01 },
  { distanceMeters: 1720, x: 814.51, y: -8.68, z: -109.87 },
  { distanceMeters: 1740, x: 829.13, y: -9.8, z: -96.2 },
  { distanceMeters: 1760, x: 843.58, y: -10.91, z: -82.36 },
  { distanceMeters: 1780, x: 858.96, y: -12.03, z: -69.59 },
  { distanceMeters: 1800, x: 875.44, y: -13.14, z: -58.42 },
  { distanceMeters: 1820, x: 894.47, y: -12.82, z: -51.46 },
  { distanceMeters: 1840, x: 914.6, y: -12.5, z: -51.49 },
  { distanceMeters: 1860, x: 932.75, y: -12.17, z: -59.32 },
  { distanceMeters: 1880, x: 947.39, y: -11.85, z: -72.53 },
  { distanceMeters: 1900, x: 957.14, y: -11.53, z: -89.41 },
  { distanceMeters: 1920, x: 960.32, y: -10.25, z: -109.2 },
  { distanceMeters: 1940, x: 960.28, y: -8.97, z: -129.21 },
  { distanceMeters: 1960, x: 960.06, y: -7.7, z: -149.22 },
  { distanceMeters: 1980, x: 959.21, y: -6.42, z: -169.18 },
  { distanceMeters: 2000, x: 953.44, y: -5.14, z: -188.12 },
  { distanceMeters: 2020, x: 942.43, y: -3.97, z: -204.77 },
  { distanceMeters: 2040, x: 926.89, y: -2.8, z: -217.29 },
  { distanceMeters: 2060, x: 910.84, y: -1.62, z: -229.15 },
  { distanceMeters: 2080, x: 894.77, y: -0.45, z: -240.97 },
  { distanceMeters: 2100, x: 878.68, y: 0.72, z: -252.77 },
  { distanceMeters: 2120, x: 862.98, y: 0.55, z: -266.45 },
  { distanceMeters: 2140, x: 855.69, y: 0.39, z: -285.51 },
  { distanceMeters: 2160, x: 859.92, y: 0.22, z: -304.73 },
  { distanceMeters: 2180, x: 875.32, y: 0.06, z: -315.83 },
  { distanceMeters: 2200, x: 894.23, y: -0.11, z: -317.07 },
  { distanceMeters: 2220, x: 913.67, y: -1.12, z: -312.27 },
  { distanceMeters: 2240, x: 932.95, y: -2.13, z: -306.76 },
  { distanceMeters: 2260, x: 952.24, y: -3.14, z: -301.26 },
  { distanceMeters: 2280, x: 971.67, y: -4.15, z: -296.47 },
  { distanceMeters: 2300, x: 991.51, y: -5.16, z: -296.13 },
] as const

export const ROUTE_LENGTH_METERS = 2300

export const ROUTE_DESCRIPTION =
  '池田側から日本平山頂方向へ向かう、実寸約2.3kmの代表区間候補'
