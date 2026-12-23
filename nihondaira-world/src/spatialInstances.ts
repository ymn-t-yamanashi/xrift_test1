import { InstancedMesh, LOD, Matrix4, Object3D, Vector3, type BufferGeometry, type Color, type Material } from 'three'
import { cacheStaticLodTransforms } from './staticLodTransforms'

export const INSTANCE_CELL_SIZE_METERS = 320

export interface SpatialInstance {
  matrix: Matrix4
  color?: Color
}

// 共有形状を保ったまま、描画範囲外の植生をセル単位で除外できるようにする。
export const groupSpatialInstances = (instances: readonly SpatialInstance[], cellSize = INSTANCE_CELL_SIZE_METERS) => {
  if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('セル幅は正の有限値が必要です')
  const cells = new Map<string, SpatialInstance[]>()
  for (const instance of instances) {
    const elements = instance.matrix.elements
    const key = `${Math.floor(elements[12] / cellSize)}:${Math.floor(elements[14] / cellSize)}`
    const cell = cells.get(key)
    if (cell) cell.push(instance)
    else cells.set(key, [instance])
  }
  return [...cells].map(([key, entries]) => ({ key, entries }))
}

// 小さな金具などを区画単位で距離除外する。行列は区画中心からの相対位置にする。
export const createDistanceLimitedInstanceCell = (
  entries: readonly SpatialInstance[], geometry: BufferGeometry, material: Material, distance: number, castShadow: boolean,
) => {
  if (!entries.length || !Number.isFinite(distance) || distance <= 0) throw new RangeError('配置と表示距離が必要です')
  const center = new Vector3()
  for (const { matrix } of entries) center.add(new Vector3().setFromMatrixPosition(matrix))
  center.divideScalar(entries.length)
  const mesh = new InstancedMesh(geometry, material, entries.length)
  let radius = 0
  entries.forEach(({ matrix, color }, index) => {
    radius = Math.max(radius, new Vector3().setFromMatrixPosition(matrix).distanceTo(center))
    const local = new Matrix4().copy(matrix)
    local.elements[12] -= center.x; local.elements[13] -= center.y; local.elements[14] -= center.z
    mesh.setMatrixAt(index, local)
    if (color) mesh.setColorAt(index, color)
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.castShadow = castShadow
  mesh.receiveShadow = true
  mesh.computeBoundingSphere()
  const lod = new LOD()
  lod.position.copy(center)
  lod.addLevel(mesh, 0)
  lod.addLevel(new Object3D(), distance + radius, 0.12)
  return cacheStaticLodTransforms(lod)
}

export const disposeDistanceLimitedInstanceCell = (lod: LOD) => {
  for (const { object } of lod.levels) if (object instanceof InstancedMesh) object.dispose()
}
