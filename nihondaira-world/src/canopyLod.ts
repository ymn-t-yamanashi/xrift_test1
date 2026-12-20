import { InstancedMesh, LOD, Matrix4, Vector3, type BufferGeometry, type Material } from 'three'
import type { SpatialInstance } from './spatialInstances'

export const CANOPY_CELL_SIZE_METERS = 160
export const CANOPY_LOD_DISTANCE_METERS = 90
export const CANOPY_LOD_HYSTERESIS = 0.12
export const CANOPY_DETAIL_CELL_SIZE_METERS = 64
export const CANOPY_DETAIL_DISTANCE_METERS = 18

// 区画の中心を基準に、同じ配置と色を近距離・遠距離の両方で使用する。
export const createCanopyLodCell = (
  entries: readonly SpatialInstance[], nearGeometry: BufferGeometry, farGeometry: BufferGeometry, material: Material,
  detailedGeometry?: BufferGeometry, detailedMaterial?: Material, farMaterial?: Material,
  castShadow = true, nearDistance = CANOPY_LOD_DISTANCE_METERS,
) => {
  if (entries.length === 0) throw new RangeError('樹冠区画には配置が必要です')
  const center = new Vector3()
  for (const { matrix } of entries) center.add(new Vector3().setFromMatrixPosition(matrix))
  center.divideScalar(entries.length)
  // 区画の端にある木も、カメラに近い間は近距離形状を保つ。
  let radius = 0
  const position = new Vector3()
  for (const { matrix } of entries) {
    position.setFromMatrixPosition(matrix)
    radius = Math.max(radius, position.distanceTo(center))
  }
  const near = new InstancedMesh(nearGeometry, material, entries.length)
  const far = new InstancedMesh(farGeometry, farMaterial ?? material, entries.length)
  const detailed = detailedGeometry ? new InstancedMesh(detailedGeometry, detailedMaterial ?? material, entries.length) : undefined
  const meshes = detailed ? [detailed, near, far] : [near, far]
  const relative = new Matrix4()
  entries.forEach(({ matrix, color }, index) => {
    relative.copy(matrix)
    relative.elements[12] -= center.x
    relative.elements[13] -= center.y
    relative.elements[14] -= center.z
    for (const mesh of meshes) {
      mesh.setMatrixAt(index, relative)
      if (color) mesh.setColorAt(index, color)
    }
  })
  for (const mesh of meshes) {
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
  }
  far.visible = false
  const lod = new LOD()
  lod.position.copy(center)
  if (detailed) {
    near.visible = false
    lod.addLevel(detailed, 0)
    lod.addLevel(near, CANOPY_DETAIL_DISTANCE_METERS + radius, CANOPY_LOD_HYSTERESIS)
  } else {
    lod.addLevel(near, 0)
  }
  lod.addLevel(far, nearDistance + radius, CANOPY_LOD_HYSTERESIS)
  return lod
}

// 形状と材質は複数区画で共有するため、区画固有のインスタンスだけを破棄する。
export const disposeCanopyLodCell = (lod: LOD) => {
  for (const { object } of lod.levels) (object as InstancedMesh).dispose()
}
