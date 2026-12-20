import { TUNNEL } from './route'

export const TUNNEL_TERRAIN_DATUM = 73.09
export const TUNNEL_INNER_HALF_WIDTH = 4.8
export const TUNNEL_ARCH_SPRING_HEIGHT = 4.1
export const TUNNEL_ARCH_RISE = 1.15
export const TUNNEL_COVER_TRANSITION = 24
const smooth = (t: number) => {
  const v = Math.max(0, Math.min(1, t))
  return v * v * (3 - 2 * v)
}

export const isTunnelTerrainInfluence = (station: number, distance: number) =>
  station > TUNNEL.fromMeters - TUNNEL_COVER_TRANSITION
  && station < TUNNEL.toMeters + TUNNEL_COVER_TRANSITION && distance < 40

export const getTunnelArchHeight = (lateral: number) =>
  TUNNEL_ARCH_SPRING_HEIGHT + TUNNEL_ARCH_RISE * Math.sqrt(Math.max(0, 1 - (lateral / TUNNEL_INNER_HALF_WIDTH) ** 2))

// 坑口の側方と隧道上部だけを公開地表へ近づける。路面と内空は保護する。
export const getTunnelTerrainHeight = (
  base: number, road: number, station: number, distance: number, ground: number | null,
) => {
  if (!isTunnelTerrainInfluence(station, distance) || distance <= TUNNEL_INNER_HALF_WIDTH) return base
  const alongSpan = TUNNEL_COVER_TRANSITION + 12
  const along = smooth((station - TUNNEL.fromMeters + TUNNEL_COVER_TRANSITION) / alongSpan)
    * smooth((TUNNEL.toMeters + TUNNEL_COVER_TRANSITION - station) / alongSpan)
  // 坑口の外側では路肩と斜面を長めにつなぐ。
  const portal = Math.max(1 - smooth((station - TUNNEL.fromMeters) / 8),
    1 - smooth((TUNNEL.toMeters - station) / 8))
  const lateral = smooth((distance - TUNNEL_INNER_HALF_WIDTH) / (1.3 + 5 * portal))
    * (1 - smooth((distance - 12) / 28))
  const bank = road + Math.max(0, 5.8 - (distance - TUNNEL_INNER_HALF_WIDTH) * 0.8)
  const target = Math.max(base, bank, ground === null ? base : ground - TUNNEL_TERRAIN_DATUM)
  return base + (target - base) * along * lateral
}

// 内空を覆う地表。公開標高が坑口の天端を下回る箇所は最低限の土被りを推定する。
export const getTunnelCoverHeight = (road: number, lateral: number, ground: number | null) => {
  const arch = getTunnelArchHeight(Math.max(-TUNNEL_INNER_HALF_WIDTH, Math.min(TUNNEL_INNER_HALF_WIDTH, lateral)))
  return Math.max(road + arch + 0.65, ground === null ? -Infinity : ground - TUNNEL_TERRAIN_DATUM)
}
