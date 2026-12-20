import { BufferGeometry, Color, Float32BufferAttribute } from 'three'

// 国土地理院「日本の主な山岳」の剣ヶ峯。座標は道路と同じ東・南向きの軸へ変換する。
export const FUJI_SUMMIT = { latitude: 35 + 21 / 60 + 39 / 3600, longitude: 138 + 43 / 60 + 39 / 3600, altitude: 3776 }
const originLatitude = 34.9812895, originLongitude = 138.4385976
export const FUJI_POSITION = {
  x: (FUJI_SUMMIT.longitude - originLongitude) * 111320 * Math.cos(originLatitude * Math.PI / 180),
  z: (originLatitude - FUJI_SUMMIT.latitude) * 111320,
}
export const FUJI_VIEW_DISTANCE = 2600
const EARTH_RADIUS = 6371000
const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

// 遠方の山を視野内に投影し、移動中も実方位と見かけの高さを合わせる。
export const getFujiProjection = (cameraX: number, cameraY: number, cameraZ: number) => {
  const dx = FUJI_POSITION.x - cameraX, dz = FUJI_POSITION.z - cameraZ
  const distance = Math.hypot(dx, dz)
  const scale = FUJI_VIEW_DISTANCE / Math.max(distance, 1)
  const curvature = 0.85 * distance * distance / (2 * EARTH_RADIUS)
  return {
    x: cameraX + dx * scale,
    y: cameraY - (cameraY + curvature) * scale,
    z: cameraZ + dz * scale,
    scale,
  }
}

// 山肌と雪の境界は手続き生成した近似。地形データや写真は使わない。
export const createFujiGeometry = () => {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const sectors = 112, radius = 16000, crater = 0.022
  const rings = [...Array.from({ length: 65 }, (_, i) => i / 64), crater, 1.08, 1.18].sort((a, b) => a - b)
  const rock = new Color('#697e90'), lower = new Color('#91a5b2')
  const snow = new Color('#dce5e8'), haze = new Color('#b7c9d3')
  for (const r of rings) {
    for (let sector = 0; sector <= sectors; sector += 1) {
      const angle = sector / sectors * Math.PI * 2
      const ridge = Math.sin(angle * 19 + Math.sin(angle * 7) * 0.8 + r * 3)
      const fine = Math.sin(angle * 37 - r * 8) * 0.35
      const radial = 1 + Math.sin(angle * 3 + 0.7) * 0.055 + Math.cos(angle * 5) * 0.025
      const h = r < crater
        ? 3500 + (FUJI_SUMMIT.altitude - 3500) * smooth(r / crater)
        : FUJI_SUMMIT.altitude * Math.pow(Math.max(0, 1 - (r - crater) / (1 - crater)), 1.62)
      const erosion = (ridge + fine) * 80 * Math.sin(Math.PI * r) * smooth((r - crater) / 0.07)
      // 山麓の外縁を地平線の下へ延ばし、空中に平らな端が見えるのを防ぐ。
      const height = r > 1 ? -(r - 1) * 18000 : Math.max(0, h + erosion)
      positions.push(Math.cos(angle) * radius * r * radial, height, Math.sin(angle) * radius * r * radial)
      const snowLine = 2850 + Math.sin(angle * 9 + 1) * 150 + ridge * 85
      const snowAmount = smooth((height - snowLine) / 130)
      const color = lower.clone().lerp(rock, smooth(height / 2200))
        .lerp(snow, snowAmount)
        .multiplyScalar(0.95 + 0.045 * Math.cos(angle - 0.6) + 0.035 * ridge)
        .lerp(haze, 0.30 + 0.22 * (1 - smooth(height / 2500)))
      colors.push(color.r, color.g, color.b)
    }
  }
  for (let ring = 0; ring < rings.length - 1; ring += 1) for (let sector = 0; sector < sectors; sector += 1) {
    const a = ring * (sectors + 1) + sector, b = a + sectors + 1
    indices.push(a, a + 1, b, b, a + 1, b + 1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return geometry
}
