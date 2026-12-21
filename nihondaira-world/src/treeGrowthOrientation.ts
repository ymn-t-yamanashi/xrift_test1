import { Quaternion, Vector3 } from 'three'

const sample = (x: number, z: number, seed: number) => {
  let h = Math.imul(Math.round(x * 4) ^ seed, 0x45d9f3b) ^ Math.imul(Math.round(z * 4), 0x27d4eb2d)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// 幹と樹冠で同じ回転を使う。樹冠の推定位置からの移動は高さに応じて制限する。
export const getTreeGrowthRotation = (
  x: number, z: number, yaw: number, species: 'broadleaf' | 'conifer', heightMeters: number,
) => {
  const up = new Vector3(0, 1, 0)
  const direction = sample(x, z, 71) * Math.PI * 2
  const strength = sample(x, z, 193) ** 1.7
  const angle = Math.min((species === 'broadleaf' ? 4.5 : 2.5) * Math.PI / 180 * strength,
    Math.atan(0.65 / Math.max(1, heightMeters)))
  const lean = new Vector3(Math.sin(angle) * Math.cos(direction), Math.cos(angle), Math.sin(angle) * Math.sin(direction))
  return new Quaternion().setFromUnitVectors(up, lean)
    .multiply(new Quaternion().setFromAxisAngle(up, yaw))
}
