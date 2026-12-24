import { Box3, DynamicDrawUsage, Group, InstancedMesh, Sphere, Vector3, type BufferAttribute, type BufferGeometry, type Material } from 'three'
import type { SpatialInstance } from './spatialInstances'
import { cacheStaticMeshGroup, cacheStaticSubtree } from './staticMeshGroup'

// 遠景は固定配置を使い、近景は視点に近い個体だけを描く。
export const createBudgetTreeCell = (
  entries: readonly SpatialInstance[], nearGeometry: BufferGeometry, farGeometry: BufferGeometry,
  nearMaterial: Material, farMaterial: Material, nearLimit: number, farLimit: number,
) => {
  if (!entries.length || nearLimit <= 0 || farLimit <= nearLimit) throw new RangeError('樹木区画の設定が不正です')
  const near = new InstancedMesh(nearGeometry, nearMaterial, 0)
  const far = new InstancedMesh(farGeometry, farMaterial, entries.length)
  const bounds = new Box3(), p = new Vector3(), size = new Vector3(), anchor = new Vector3()
  const anchors = new Float32Array(entries.length * 3)
  const order = Int32Array.from(entries, (_, i) => i), slots = Int32Array.from(order)
  entries.forEach(({ matrix, color }, i) => {
    far.setMatrixAt(i, matrix)
    if (color) far.setColorAt(i, color)
    anchor.set(0, 2.6, 0).applyMatrix4(matrix).toArray(anchors, i * 3)
    p.setFromMatrixPosition(matrix); size.setFromMatrixScale(matrix)
    bounds.expandByPoint(p.clone().add(new Vector3(-size.x * 3, -1, -size.z * 3)))
    bounds.expandByPoint(p.clone().add(new Vector3(size.x * 3, size.y * 5, size.z * 3)))
  })
  // 近景と遠景は同じ行列・色を参照し、近景の個体を配列の先頭に並べる。
  near.instanceMatrix = far.instanceMatrix
  near.instanceColor = far.instanceColor
  far.instanceMatrix.setUsage(DynamicDrawUsage)
  far.instanceColor?.setUsage(DynamicDrawUsage)
  far.instanceMatrix.needsUpdate = true
  if (far.instanceColor) far.instanceColor.needsUpdate = true
  far.computeBoundingSphere(); near.boundingSphere = bounds.getBoundingSphere(new Sphere())
  const group = new Group()
  group.add(near, far)
  let gpuReleased = false
  const releaseGpu = () => {
    if (gpuReleased) return
    gpuReleased = true
    // 非表示の区画では、行列・色のGPUバッファも解放する。
    near.dispose(); far.dispose()
  }
  const markGpuUsed = () => { gpuReleased = false }
  // インスタンスの行列は更新しても、区画とメッシュ自体の変換は固定する。
  const restoreTransforms = cacheStaticMeshGroup(group)
  const swapBuffer = (attribute: BufferAttribute, a: number, b: number) => {
    const array = attribute.array, size = attribute.itemSize, x = a * size, y = b * size
    for (let c = 0; c < size; c++) {
      const value = array[x + c]
      array[x + c] = array[y + c]; array[y + c] = value
    }
  }
  const update = (camera: Vector3) => {
    const distance = bounds.distanceToPoint(camera)
    group.visible = distance <= farLimit
    near.visible = distance <= nearLimit + 5
    if (!group.visible || !near.visible) return
    let count = 0, firstChanged = entries.length, lastChanged = -1
    for (let i = 0; i < entries.length; i++) {
      const dx = anchors[i * 3] - camera.x, dy = anchors[i * 3 + 1] - camera.y, dz = anchors[i * 3 + 2] - camera.z
      // 次回の5m更新までに近づく個体も保持する。
      if (dx * dx + dy * dy + dz * dz > (nearLimit + 10) ** 2) continue
      const slot = slots[i]
      if (slot !== count) {
        const other = order[count]
        order[count] = i; order[slot] = other
        slots[i] = count; slots[other] = slot
        swapBuffer(far.instanceMatrix, count, slot)
        if (far.instanceColor) swapBuffer(far.instanceColor, count, slot)
        firstChanged = Math.min(firstChanged, count); lastChanged = Math.max(lastChanged, slot)
      }
      count++
    }
    near.count = count; near.visible = count > 0
    if (lastChanged >= 0) {
      // 描画済みのバッファは変更範囲だけを転送する。
      for (const attribute of [far.instanceMatrix, far.instanceColor]) if (attribute) {
        attribute.addUpdateRange(firstChanged * attribute.itemSize, (lastChanged - firstChanged + 1) * attribute.itemSize)
        attribute.needsUpdate = true
      }
    }
  }
  return { group, near, far, bounds, update, releaseGpu, markGpuUsed,
    dispose: () => { restoreTransforms(); releaseGpu() } }
}

// 遠い大区画は子の樹木区画の描画探索も省く。
export const createBudgetTreeBatches = (cells: ReturnType<typeof createBudgetTreeCell>[], size = 480) => {
  if (!Number.isFinite(size) || size <= 0) throw new RangeError('樹木区画幅が不正です')
  const batches = new Map<string, { group: Group; bounds: Box3; cells: typeof cells }>()
  const center = new Vector3()
  for (const cell of cells) {
    cell.bounds.getCenter(center)
    const key = Math.floor(center.x / size) + ':' + Math.floor(center.z / size)
    let batch = batches.get(key)
    if (!batch) { batch = { group: new Group(), bounds: new Box3(), cells: [] }; batches.set(key, batch) }
    batch.bounds.union(cell.bounds); batch.cells.push(cell); batch.group.add(cell.group)
  }
  return [...batches.values()].map(batch => {
    const restore = cacheStaticSubtree(batch.group)
    return { ...batch, dispose: restore }
  })
}
