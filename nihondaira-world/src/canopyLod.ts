import { Color, Group, InstancedMesh, LOD, Matrix4, Object3D, Vector3, type BufferGeometry, type Material } from 'three'
import type { SpatialInstance } from './spatialInstances'
import { cacheStaticLodTransforms } from './staticLodTransforms'

export const CANOPY_CELL_SIZE_METERS = 160
export const CANOPY_LOD_DISTANCE_METERS = 90
export const CANOPY_LOD_HYSTERESIS = 0.12
export const CANOPY_DETAIL_CELL_SIZE_METERS = 64
export const CANOPY_DETAIL_DISTANCE_METERS = 18

// カメラ位置が変わらないフレームでは、株ごとの距離を再計算しない。
const createDistanceChangeGuard = () => {
  const previous = new Vector3()
  let initialized = false
  return {
    begin(position: Vector3) {
      if (initialized && position.equals(previous)) return false
      previous.copy(position)
      initialized = true
      return true
    },
  }
}

// 区画の中心を基準に、同じ配置と色を近距離・遠距離の両方で使用する。
export const createCanopyLodCell = (
  entries: readonly SpatialInstance[], nearGeometry: BufferGeometry, farGeometry: BufferGeometry, material: Material,
  detailedGeometry?: BufferGeometry, detailedMaterial?: Material, farMaterial?: Material,
  castShadow = true, nearDistance = CANOPY_LOD_DISTANCE_METERS,
  maxDistance?: number, receiveShadow = true, individualDistance = false,
) => {
  if (entries.length === 0) throw new RangeError('樹冠区画には配置が必要です')
  if (maxDistance !== undefined && (!Number.isFinite(maxDistance) || maxDistance <= nearDistance))
    throw new RangeError('樹冠の表示距離は近距離切替より大きい有限値が必要です')
  const center = new Vector3()
  for (const { matrix } of entries) center.add(new Vector3().setFromMatrixPosition(matrix))
  center.divideScalar(entries.length)
  // 区画の端にある木も、カメラに近い間は近距離形状を保つ。
  let radius = 0
  const position = new Vector3()
  let detailRadius = 0
  for (const { matrix } of entries) {
    position.setFromMatrixPosition(matrix)
    radius = Math.max(radius, position.distanceTo(center))
    position.set(0, 2.6, 0).applyMatrix4(matrix)
    detailRadius = Math.max(detailRadius, position.distanceTo(center))
  }
  const near = new InstancedMesh(nearGeometry, material, entries.length)
  const far = new InstancedMesh(farGeometry, farMaterial ?? material, entries.length)
  const detailed = detailedGeometry ? new InstancedMesh(detailedGeometry, detailedMaterial ?? material, entries.length) : undefined
  const localNear = detailed ? individualDistance ? near : new InstancedMesh(nearGeometry, material, entries.length) : undefined
  const meshes = detailed && localNear ? localNear === near ? [detailed, near, far] : [detailed, localNear, near, far] : [near, far]
  const relative = new Matrix4()
  const localMatrices: Matrix4[] = []
  const anchors: Vector3[] = []
  entries.forEach(({ matrix, color }, index) => {
    relative.copy(matrix)
    relative.elements[12] -= center.x
    relative.elements[13] -= center.y
    relative.elements[14] -= center.z
    if (detailed) {
      localMatrices.push(relative.clone())
      anchors.push(new Vector3(0, 2.6, 0).applyMatrix4(relative))
    }
    for (const mesh of meshes) {
      mesh.setMatrixAt(index, relative)
      if (color) mesh.setColorAt(index, color)
    }
  })
  for (const mesh of meshes) {
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.castShadow = castShadow
    mesh.receiveShadow = receiveShadow
    mesh.computeBoundingSphere()
  }
  far.visible = false
  const lod = new LOD()
  lod.position.copy(center)
  // 区画の一部だけが近い場合、木ごとに近距離と遠距離の形状を選ぶ。
  if (individualDistance && !detailed) {
    const localFar = new InstancedMesh(farGeometry, farMaterial ?? material, entries.length)
    localFar.castShadow = castShadow
    localFar.receiveShadow = receiveShadow
    localFar.count = 0
    localFar.visible = false
    const local = new Group()
    local.add(near, localFar)
    const flags = new Uint8Array(entries.length)
    const cameraPosition = new Vector3(), inverse = new Matrix4(), white = new Color(0xffffff)
    const hasColors = entries.some(e => e.color)
    const positions = entries.map(({ matrix }) => new Vector3().setFromMatrixPosition(matrix).sub(center))
    const guard = createDistanceChangeGuard()
    const matrices = entries.map(({ matrix }) => {
      const localMatrix = matrix.clone()
      localMatrix.elements[12] -= center.x
      localMatrix.elements[13] -= center.y
      localMatrix.elements[14] -= center.z
      return localMatrix
    })
    const updateLevels = lod.update.bind(lod)
    lod.update = (camera) => {
      updateLevels(camera)
      if (lod.getCurrentLevel() !== 0) return
      inverse.copy(lod.matrixWorld).invert()
      cameraPosition.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse)
      if (!guard.begin(cameraPosition)) return
      let changed = false
      for (let i = 0; i < entries.length; i++) {
        // 遠景へ移った株は、切替距離より十分近づいてから近景に戻す。
        const threshold = nearDistance * (flags[i] ? 1 - CANOPY_LOD_HYSTERESIS : 1)
        const distanceSquared = cameraPosition.distanceToSquared(positions[i])
        const flag = Number(distanceSquared >= threshold * threshold)
        if (flag !== flags[i]) { flags[i] = flag; changed = true }
      }
      if (!changed) return
      let nearCount = 0, farCount = 0
      for (let i = 0; i < entries.length; i++) {
        const mesh = flags[i] ? localFar : near
        const index = flags[i] ? farCount++ : nearCount++
        mesh.setMatrixAt(index, matrices[i])
        if (hasColors && !mesh.instanceColor) mesh.setColorAt(index, white)
        if (mesh.instanceColor) mesh.setColorAt(index, entries[i].color ?? white)
      }
      near.count = nearCount
      localFar.count = farCount
      // 全配置を含む境界を保持し、並べ替えで画面端の木が消えないようにする。
      localFar.boundingSphere = far.boundingSphere?.clone() ?? null
      for (const mesh of [near, localFar]) {
        mesh.visible = mesh.count > 0
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
    }
    lod.addLevel(local, 0)
    lod.addLevel(far, nearDistance + radius, CANOPY_LOD_HYSTERESIS)
    if (maxDistance !== undefined) lod.addLevel(new Object3D(), maxDistance + radius, CANOPY_LOD_HYSTERESIS)
    return cacheStaticLodTransforms(lod)
  }
  if (detailed && localNear) {
    const closeGroup = new Group()
    closeGroup.add(detailed, localNear)
    const localFar = individualDistance ? new InstancedMesh(farGeometry, farMaterial ?? material, entries.length) : undefined
    if (localFar) {
      localFar.castShadow = castShadow
      localFar.receiveShadow = receiveShadow
      localFar.boundingSphere = far.boundingSphere?.clone() ?? null
      localFar.count = 0
      localFar.visible = false
      closeGroup.add(localFar)
    }
    detailed.count = 0
    detailed.visible = false
    if (near !== localNear) near.visible = false
    lod.addLevel(closeGroup, 0)
    if (!localFar) lod.addLevel(near, CANOPY_DETAIL_DISTANCE_METERS + detailRadius)
    const detailedFlags = new Uint8Array(entries.length)
    const farFlags = new Uint8Array(entries.length)
    const cameraPosition = new Vector3()
    const inverse = new Matrix4()
    const white = new Color(0xffffff)
    const guard = createDistanceChangeGuard()
    const updateLevels = lod.update.bind(lod)
    lod.update = (camera) => {
      updateLevels(camera)
      if (lod.getCurrentLevel() !== 0) return
      inverse.copy(lod.matrixWorld).invert()
      cameraPosition.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse)
      if (!guard.begin(cameraPosition)) return
      let changed = false
      for (let i = 0; i < entries.length; i++) {
        const threshold = CANOPY_DETAIL_DISTANCE_METERS / (detailedFlags[i] ? 1 - CANOPY_LOD_HYSTERESIS : 1)
        const distanceSquared = cameraPosition.distanceToSquared(anchors[i])
        const flag = Number(distanceSquared < threshold * threshold)
        if (flag !== detailedFlags[i]) { detailedFlags[i] = flag; changed = true }
        if (localFar) {
          const farThreshold = nearDistance * (farFlags[i] ? 1 - CANOPY_LOD_HYSTERESIS : 1)
          const farFlag = Number(!flag && distanceSquared >= farThreshold * farThreshold)
          if (farFlag !== farFlags[i]) { farFlags[i] = farFlag; changed = true }
        }
      }
      if (!changed) return
      let detailCount = 0
      let nearCount = 0
      let farCount = 0
      for (let i = 0; i < entries.length; i++) {
        const mesh = detailedFlags[i] ? detailed : farFlags[i] && localFar ? localFar : localNear
        const index = detailedFlags[i] ? detailCount++ : farFlags[i] && localFar ? farCount++ : nearCount++
        mesh.setMatrixAt(index, localMatrices[i])
        if (localFar && entries[i].color && !mesh.instanceColor) mesh.setColorAt(index, white)
        if (mesh.instanceColor) mesh.setColorAt(index, entries[i].color ?? white)
      }
      detailed.count = detailCount
      localNear.count = nearCount
      if (localFar) localFar.count = farCount
      for (const mesh of localFar ? [detailed, localNear, localFar] : [detailed, localNear]) {
        mesh.visible = mesh.count > 0
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
    }
  } else {
    lod.addLevel(near, 0)
  }
  lod.addLevel(far, nearDistance + (detailed && individualDistance ? Math.max(radius, detailRadius) : radius), CANOPY_LOD_HYSTERESIS)
  if (maxDistance !== undefined) lod.addLevel(new Object3D(), maxDistance + radius, CANOPY_LOD_HYSTERESIS)
  return cacheStaticLodTransforms(lod)
}

// 形状と材質は複数区画で共有するため、区画固有のインスタンスだけを破棄する。
export const disposeCanopyLodCell = (lod: LOD) => {
  for (const { object } of lod.levels) object.traverse((child) => {
    if (child instanceof InstancedMesh) child.dispose()
  })
}
