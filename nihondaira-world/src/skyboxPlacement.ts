import { type Camera, type Object3D, Vector3 } from 'three'

// 描画に使うカメラの位置を使用し、遠クリップ面の内側に空を置く。
export const placeSkyboxForCamera = (sky: Object3D, camera: Camera, radius: number, position: Vector3) => {
  camera.getWorldPosition(position)
  if (sky.parent) sky.parent.worldToLocal(position)
  sky.position.copy(position)
  const far = 'far' in camera && typeof camera.far === 'number' ? camera.far : Infinity
  sky.scale.setScalar(Math.min(1, far * 0.75 / radius))
  sky.updateMatrixWorld(true)
}
