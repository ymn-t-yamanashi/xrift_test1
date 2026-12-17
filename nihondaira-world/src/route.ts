/**
 * 静岡側の代表区間用道路中心線。
 *
 * 1ワールド単位を1mとして、OSRMの暫定経路を100m間隔で再サンプリングした。
 * xは始点から東、zは始点から北を正とする地理座標を、ワールド上の進行方向に
 * 合わせて北を負へ反転している。yは国土地理院DEM5Aのサンプル標高を始点基準
 * にした暫定値で、データ利用条件が確定するまでは公開測量データとして扱わない。
 */
export interface RoutePoint {
  x: number
  y: number
  z: number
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

export const ROUTE_LENGTH_METERS = 2300

export const ROUTE_DESCRIPTION =
  '池田側から日本平山頂方向へ向かう、実寸約2.3kmの代表区間候補'
