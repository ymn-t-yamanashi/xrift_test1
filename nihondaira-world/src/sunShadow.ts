import { Vector3 } from 'three'

export const SUN_OFFSET = [30, 45, 20] as const
export const SUN_SHADOW_SIZE = 1024
export const SUN_SHADOW_BOUNDS = { left: -60, right: 80, top: 70, bottom: -70 } as const

const direction = new Vector3(...SUN_OFFSET).normalize()
const right = new Vector3(0, 1, 0).cross(direction).normalize()
const up = new Vector3().crossVectors(direction, right).normalize()
const pixelWidth = (SUN_SHADOW_BOUNDS.right - SUN_SHADOW_BOUNDS.left) / SUN_SHADOW_SIZE
const pixelHeight = (SUN_SHADOW_BOUNDS.top - SUN_SHADOW_BOUNDS.bottom) / SUN_SHADOW_SIZE
const depthStep = 0.05

// 光の投影面で影の中心をテクセル単位に揃え、移動時のちらつきを抑える。
export const getSunShadowAnchor = (cameraPosition: Vector3, result: Vector3) => {
  const x = Math.round(cameraPosition.dot(right) / pixelWidth) * pixelWidth
  const y = Math.round(cameraPosition.dot(up) / pixelHeight) * pixelHeight
  const depth = Math.round(cameraPosition.dot(direction) / depthStep) * depthStep
  return result.copy(right).multiplyScalar(x).addScaledVector(up, y).addScaledVector(direction, depth)
}
