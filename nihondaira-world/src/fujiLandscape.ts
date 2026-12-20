import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { FUJI_GRID_AXIS, FUJI_GRID_HEIGHTS } from './fujiElevationData'

// 国土地理院「日本の主な山岳」の剣ヶ峯。座標は道路と同じ東・南向きの軸へ変換する。
export const FUJI_SUMMIT = { latitude: 35 + 21 / 60 + 39 / 3600, longitude: 138 + 43 / 60 + 39 / 3600, altitude: 3776 }
const originLatitude = 34.9812895, originLongitude = 138.4385976
export const FUJI_POSITION = {
  x: (FUJI_SUMMIT.longitude - originLongitude) * 111320 * Math.cos(originLatitude * Math.PI / 180),
  z: (originLatitude - FUJI_SUMMIT.latitude) * 111320,
}
export const FUJI_VIEW_DISTANCE = 2600
export const FUJI_HEIGHT_DATUM = 73.09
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

// 公開標高で山体を形成する。雪線と大気による色の変化は推定する。
export const createFujiGeometry = () => {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const axis = FUJI_GRID_AXIS, size = axis.length, missing = -32768
  const rock = new Color('#597186'), lower = new Color('#8199a9')
  const snow = new Color('#e6edef'), haze = new Color('#b7c9d3')
  const heightAt = (i: number, j: number, fallback: number) => {
    if (i < 0 || j < 0 || i >= size || j >= size) return fallback
    const value = FUJI_GRID_HEIGHTS[j * size + i]
    return value === missing ? fallback : value / 2
  }
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const x = axis[i], z = axis[j], radius = Math.hypot(x, z)
      const height = heightAt(i, j, 0)
      const fade = smooth((radius - 10500) / 2500)
      // 外縁を地平線の下へ沈める。
      positions.push(x, (height - FUJI_HEIGHT_DATUM) * (1 - fade) - 2400 * fade, z)
      const left = Math.max(0, i - 1), right = Math.min(size - 1, i + 1)
      const north = Math.max(0, j - 1), south = Math.min(size - 1, j + 1)
      const dx = (heightAt(right, j, height) - heightAt(left, j, height)) / (axis[right] - axis[left])
      const dz = (heightAt(i, south, height) - heightAt(i, north, height)) / (axis[south] - axis[north])
      const light = Math.max(0, (-dx * 30 + 45 - dz * 20) / (Math.hypot(dx, 1, dz) * Math.hypot(30, 45, 20)))
      const snowLine = 2850 + Math.sin(x / 270 + z / 410) * 120 + Math.min(1, Math.hypot(dx, dz)) * 100
      const color = lower.clone().lerp(rock, smooth(height / 2200))
        .lerp(snow, smooth((height - snowLine) / 130))
        .multiplyScalar(0.60 + light * 0.56)
        .lerp(haze, 0.24 + 0.20 * (1 - smooth(height / 2500)))
      colors.push(color.r, color.g, color.b)
    }
  }
  for (let j = 0; j < size - 1; j += 1) for (let i = 0; i < size - 1; i += 1) {
    const a = j * size + i, b = a + 1, c = a + size, d = c + 1
    if (Math.hypot((axis[i] + axis[i + 1]) / 2, (axis[j] + axis[j + 1]) / 2) > 13000) continue
    if ([a, b, c, d].some(index => FUJI_GRID_HEIGHTS[index] === missing)) continue
    indices.push(a, c, b, b, c, d)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return geometry
}
