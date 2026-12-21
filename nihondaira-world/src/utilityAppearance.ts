import { BoxGeometry, CylinderGeometry, DataTexture, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Quaternion, RepeatWrapping, RGBAFormat, SRGBColorSpace, Vector2, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { UTILITY_POLE_HEIGHT } from './utilityLines'

export const UTILITY_POLE_TEXTURE_WIDTH = 128
export const UTILITY_POLE_TEXTURE_HEIGHT = 512

const hash = (x: number, y: number, seed: number) => {
  let n = Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d) ^ seed
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}
const noise = (x: number, y: number, period: number, seed: number) => {
  const ix = Math.floor(x), iy = Math.floor(y)
  const smooth = (v: number) => v * v * (3 - 2 * v)
  const u = smooth(x - ix), v = smooth(y - iy)
  const at = (dx: number, dy: number) => hash(((ix + dx) % period + period) % period, iy + dy, seed)
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v)
    + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
}

// 柱の下端に湿りを寄せ、周方向に連続する細粒のコンクリート面を作る。
export const createUtilityPolePixels = () => {
  const width = UTILITY_POLE_TEXTURE_WIDTH, height = UTILITY_POLE_TEXTURE_HEIGHT
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width, v = (y + 0.5) / height
    const streak = noise(u * 18, v * 3, 18, 521)
    const cloud = noise(u * 7, v * 19, 7, 523)
    const grain = (hash(x, y, 527) - 0.5) * 9
    const damp = Math.max(0, 1 - v / (0.10 + cloud * 0.07))
    const tone = (streak - 0.5) * 8 + (cloud - 0.5) * 10 + grain - damp * 22
    const i = (y * width + x) * 4
    pixels[i] = 166 + tone - damp * 3
    pixels[i + 1] = 164 + tone
    pixels[i + 2] = 154 + tone - damp * 3
    pixels[i + 3] = 255
  }
  return pixels
}

export const createUtilityPoleTexture = () => {
  const texture = new DataTexture(createUtilityPolePixels(), UTILITY_POLE_TEXTURE_WIDTH, UTILITY_POLE_TEXTURE_HEIGHT, RGBAFormat)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export const createUtilityPoleGeometry = () => new CylinderGeometry(0.10, 0.14, UTILITY_POLE_HEIGHT, 12)

// 腕金の下に斜材と柱の締付金具をまとめる。
export const createUtilityCrossarmGeometry = () => {
  const parts: BufferGeometry[] = [new BoxGeometry(1.65, 0.12, 0.12)]
  for (const side of [-1, 1]) {
    const start = new Vector3(0, -0.68, 0), end = new Vector3(side * 0.64, -0.04, 0)
    const direction = end.clone().sub(start)
    const brace = new BoxGeometry(0.055, direction.length(), 0.055)
    brace.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()))
    brace.translate((start.x + end.x) / 2, (start.y + end.y) / 2, 0)
    parts.push(brace)
  }
  for (const y of [0, -0.68]) {
    const band = new CylinderGeometry(0.125, 0.13, 0.085, 12)
    band.translate(0, y, 0)
    parts.push(band)
  }
  const geometry = mergeGeometries(parts)
  parts.forEach(part => part.dispose())
  if (!geometry) throw new Error('腕金の形状を結合できません')
  return geometry
}

// 碍子の傘を段状にし、上下端を閉じる。
export const createUtilityInsulatorGeometry = () => {
  const profile: Vector2[] = [new Vector2(0, -0.16), new Vector2(0.045, -0.16)]
  for (let i = 0; i < 3; i++) {
    const y = -0.13 + i * 0.082
    profile.push(new Vector2(0.045, y), new Vector2(0.085, y + 0.018),
      new Vector2(0.084, y + 0.03), new Vector2(0.045, y + 0.052))
  }
  profile.push(new Vector2(0.049, 0.13), new Vector2(0.043, 0.16), new Vector2(0, 0.16))
  return new LatheGeometry(profile, 12)
}
