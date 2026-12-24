import { Frustum, Matrix4, Vector3, type ArrayCamera, type Box3, type BufferGeometry, type Camera, type Group, type Mesh } from 'three'
import { TERRAIN_LOD_DISTANCE_METERS } from './terrainSimplification'

// XRでは両目のいずれかに入る区画だけを描画・GPU常駐対象にする。
export const createMultiViewFrustum = () => {
  const frustums: Frustum[] = []
  const projections: Matrix4[] = []
  return {
    update: (camera: Camera, world: Matrix4) => {
      const views = (camera as ArrayCamera).isArrayCamera ? (camera as ArrayCamera).cameras : [camera]
      frustums.length = views.length
      for (let index = 0; index < views.length; index++) {
        const view = views[index]
        const projection = projections[index] ??= new Matrix4()
        const frustum = frustums[index] ??= new Frustum()
        projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse).multiply(world)
        frustum.setFromProjectionMatrix(projection)
      }
    },
    intersects: (bounds: Box3) => frustums.length === 0 || frustums.some(frustum => frustum.intersectsBox(bounds)),
  }
}

// 親座標系の境界箱で視野と距離を判定する。
export const createGeometryVisibility = (
  distantByFull = new Map<BufferGeometry, BufferGeometry>(),
  lodDistance = TERRAIN_LOD_DISTANCE_METERS,
) => {
  const frustum = new Frustum()
  const projection = new Matrix4()
  const inverse = new Matrix4()
  const cameraLocal = new Vector3()
  const eyePositions: Vector3[] = []
  const pairs = new WeakMap<Mesh, { full: BufferGeometry; distant: BufferGeometry }>()
  const update = (group: Group, camera: Camera, presenting: boolean, cullToFrustum = true) => {
    if (!presenting && cullToFrustum) {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld)
      frustum.setFromProjectionMatrix(projection)
    }
    inverse.copy(group.matrixWorld).invert()
    cameraLocal.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse)
    const eyes = presenting && (camera as ArrayCamera).isArrayCamera ? (camera as ArrayCamera).cameras : []
    for (let i = 0; i < eyes.length; i++) {
      eyePositions[i] ??= new Vector3()
      eyePositions[i].setFromMatrixPosition(eyes[i].matrixWorld).applyMatrix4(inverse)
    }
    for (const child of group.children) {
      const mesh = child as Mesh
      let pair = pairs.get(mesh)
      if (!pair) {
        const distant = distantByFull.get(mesh.geometry)
        if (distant) { pair = { full: mesh.geometry, distant }; pairs.set(mesh, pair) }
      }
      const bounds = (pair?.full ?? mesh.geometry)?.boundingBox
      // VRでは左右の視野を両方含めるため、通常の描画判定に任せる。
      child.visible = presenting || !cullToFrustum || !bounds || frustum.intersectsBox(bounds)
      if (pair && bounds) {
        const threshold = lodDistance + (mesh.geometry === pair.distant ? -10 : 10)
        // VRでは両眼から十分離れた区画だけを簡略化する。
        let distance = presenting ? (eyes.length ? Infinity : 0) : bounds.distanceToPoint(cameraLocal)
        for (let i = 0; i < eyes.length; i++) distance = Math.min(distance, bounds.distanceToPoint(eyePositions[i]))
        mesh.geometry = distance > threshold ? pair.distant : pair.full
      }
    }
  }
  return { update }
}
