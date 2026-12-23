import { Color, Group, InstancedMesh, LOD, Matrix3, Matrix4, Object3D, Vector3, type BufferGeometry, type Camera } from 'three'
import { CANOPY_FAR_FADE_HALF_WIDTH, getCanopyFadeMask, type CanopyFadeMaterials } from './canopyFade'
import { cacheStaticLodTransforms } from './staticLodTransforms'
import type { SpatialInstance } from './spatialInstances'

// 樹冠の移行帯だけ隣接する二つの形状を保持する。
export const createFadingCanopyLodCell = (
  entries: readonly SpatialInstance[], detailGeometry: BufferGeometry | undefined, nearGeometry: BufferGeometry,
  farGeometry: BufferGeometry, materials: CanopyFadeMaterials, castShadow = true, receiveShadow = true,
) => {
  if (!entries.length || !!detailGeometry !== materials.hasDetail) throw new RangeError('樹冠区画の配置または形状が不正です')
  const center = new Vector3(), position = new Vector3(), anchor = new Vector3()
  for (const { matrix } of entries) center.add(position.setFromMatrixPosition(matrix))
  center.divideScalar(entries.length)
  const make = (geometry: BufferGeometry, role: CanopyFadeMaterials['detail']) => {
    const mesh = new InstancedMesh(geometry, role.surface, entries.length)
    mesh.customDepthMaterial = role.depth
    mesh.customDistanceMaterial = role.distance
    mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow
    return mesh
  }
  const detail = detailGeometry ? make(detailGeometry, materials.detail) : undefined
  const near = make(nearGeometry, materials.near)
  const localFar = make(farGeometry, materials.far), far = make(farGeometry, materials.far)
  const active = [...(detail ? [{ bit: 1, mesh: detail }] : []), { bit: 2, mesh: near }, { bit: 4, mesh: localFar }]
  const meshes = [...active.map(({ mesh }) => mesh), far], matrices: Matrix4[] = [], anchors: Vector3[] = []
  entries.forEach(({ matrix, color }, i) => {
    const local = matrix.clone()
    local.elements[12] -= center.x; local.elements[13] -= center.y; local.elements[14] -= center.z
    matrices.push(local); anchors.push(new Vector3(0, materials.anchorHeight, 0).applyMatrix4(local))
    for (const mesh of meshes) {
      mesh.setMatrixAt(i, local)
      if (color) mesh.setColorAt(i, color)
    }
  })
  for (const mesh of meshes) {
    mesh.computeBoundingSphere()
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
  const group = new Group()
  group.add(...active.map(({ mesh }) => mesh))
  const lod = new LOD()
  lod.position.copy(center)
  lod.addLevel(group, 0)
  lod.addLevel(far, materials.farDistance + CANOPY_FAR_FADE_HALF_WIDTH)
  if (materials.maxDistance !== undefined) lod.addLevel(new Object3D(), materials.maxDistance)
  const select = lod.update.bind(lod)
  const flags = new Uint8Array(entries.length).fill(255), white = new Color(0xffffff)
  const cameraWorld = new Vector3(), linear = new Matrix3(), previousWorld = new Matrix4()
  let initialized = false, radius = 0
  const updateRadius = () => {
    if (!initialized || !previousWorld.equals(lod.matrixWorld)) {
      initialized = true; previousWorld.copy(lod.matrixWorld); linear.setFromMatrix4(lod.matrixWorld)
      radius = 0
      for (const point of anchors) radius = Math.max(radius, anchor.copy(point).applyMatrix3(linear).length())
    }
    return radius
  }
  // 大区画も個々の樹木の広がりを含む距離で判定する。
  if (materials.maxDistance !== undefined)
    lod.userData.getDistanceLodLimit = () => materials.maxDistance! + updateRadius()
  lod.update = (camera: Camera) => {
    updateRadius()
    const zoom = (camera as Camera & { zoom?: number }).zoom ?? 1
    lod.levels[1].distance = zoom > 0 ? (materials.farDistance + CANOPY_FAR_FADE_HALF_WIDTH + radius) / zoom : Infinity
    if (materials.maxDistance !== undefined)
      lod.levels[2].distance = zoom > 0 ? (materials.maxDistance + radius) / zoom : Infinity
    select(camera)
    if (lod.getCurrentLevel() !== 0) return
    cameraWorld.setFromMatrixPosition(camera.matrixWorld)
    let changed = false
    for (let i = 0; i < entries.length; i++) {
      const distance = anchor.copy(anchors[i]).applyMatrix4(lod.matrixWorld).distanceTo(cameraWorld)
      const mask = getCanopyFadeMask(distance, materials.farDistance, materials.hasDetail, materials.maxDistance)
      if (flags[i] !== mask) { flags[i] = mask; changed = true }
    }
    if (!changed) return
    for (const { bit, mesh } of active) {
      let count = 0
      for (let i = 0; i < entries.length; i++) {
        if (!(flags[i] & bit)) continue
        mesh.setMatrixAt(count, matrices[i])
        if (mesh.instanceColor) mesh.setColorAt(count, entries[i].color ?? white)
        count++
      }
      mesh.count = count; mesh.visible = count > 0
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
  for (const { mesh } of active) { mesh.count = 0; mesh.visible = false }
  return cacheStaticLodTransforms(lod)
}
