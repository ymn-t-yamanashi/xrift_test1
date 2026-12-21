import { BoxGeometry, CylinderGeometry, RingGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// 最高速度標識の寸法は景観用の推定値。ローカル +Z が表示面。
export const SPEED_SIGN_ASSEMBLY = {
  radius: 0.353,
  plateThickness: 0.006,
  lipDepth: 0.018,
  lipThickness: 0.006,
  faceSize: 0.74,
  faceZ: 0.0045,
  postZ: -0.078,
  postTop: 2.23,
  centerY: 2.02,
  bracketZ: -0.0245,
  bracketDepth: 0.043,
  bracketWidth: 0.30,
  bracketOffsetY: 0.14,
} as const

// 板・縁・金具を一つの描画にまとめる。原点は板の中心。
export const createSpeedSignMountGeometry = () => {
  const s = SPEED_SIGN_ASSEMBLY
  const parts: BufferGeometry[] = [
    new CylinderGeometry(s.radius, s.radius, s.plateThickness, 48).rotateX(Math.PI / 2),
    new CylinderGeometry(s.radius, s.radius, s.lipDepth, 48, 1, true)
      .rotateX(Math.PI / 2).translate(0, 0, -s.plateThickness / 2 - s.lipDepth / 2),
    new RingGeometry(s.radius - s.lipThickness, s.radius, 48)
      .rotateY(Math.PI).translate(0, 0, -s.plateThickness / 2 - s.lipDepth),
  ]
  for (const dy of [-s.bracketOffsetY, s.bracketOffsetY]) {
    parts.push(new BoxGeometry(s.bracketWidth, 0.028, s.bracketDepth)
      .translate(0, dy, s.bracketZ))
    for (const bx of [-0.11, 0.11]) {
      parts.push(new CylinderGeometry(0.008, 0.008, 0.006, 6)
        .rotateX(Math.PI / 2).translate(bx, dy, s.bracketZ - s.bracketDepth / 2 - 0.003))
    }
  }
  const geometry = mergeGeometries(parts)
  parts.forEach(part => part.dispose())
  if (!geometry) throw new Error('最高速度標識の金属部品を結合できません')
  geometry.computeBoundingBox()
  return geometry
}
