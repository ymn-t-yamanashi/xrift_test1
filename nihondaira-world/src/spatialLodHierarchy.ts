import { Group, InstancedMesh, LOD, Matrix3, Matrix4, Object3D, Vector3, type Camera } from 'three'
import { cacheStaticLodTransforms } from './staticLodTransforms'

// 最終レベルが非表示の小区画をまとめ、すべて表示距離外なら探索を省く。
export const createDistanceLodHierarchy = (source: readonly LOD[], coarseSize: number) => {
  if (!Number.isFinite(coarseSize) || coarseSize <= 0) throw new RangeError('大区画幅が不正です')
  const groups = new Map<string, LOD[]>()
  for (const cell of source) {
    const key = `${Math.floor(cell.position.x / coarseSize)}:${Math.floor(cell.position.z / coarseSize)}`
    const cells = groups.get(key)
    if (cells) cells.push(cell)
    else groups.set(key, [cell])
  }
  const root = new Group()
  for (const cells of groups.values()) {
    const center = new Vector3()
    for (const cell of cells) center.add(cell.position)
    center.divideScalar(cells.length)
    const group = new Group()
    group.position.copy(center).negate()
    for (const cell of cells) {
      const last = cell.levels[cell.levels.length - 1]
      if (!last || last.object.type !== 'Object3D' || last.object.children.length)
        throw new Error('最終LODは非表示の空区画が必要です')
      group.add(cell)
    }
    const lod = new LOD()
    lod.position.copy(center)
    lod.addLevel(group, 0)
    lod.addLevel(new Object3D(), 0)
    const select = lod.update.bind(lod)
    const previousWorld = new Matrix4(), linear = new Matrix3(), offset = new Vector3()
    let worldInitialized = false, previousZoom = NaN, threshold = 0
    lod.update = (camera: Camera) => {
      const zoom = (camera as Camera & { zoom?: number }).zoom ?? 1
      if (!worldInitialized || !previousWorld.equals(lod.matrixWorld) || zoom !== previousZoom) {
        previousWorld.copy(lod.matrixWorld); worldInitialized = true; previousZoom = zoom
        linear.setFromMatrix4(lod.matrixWorld)
        threshold = 0
        for (const cell of cells) {
          const last = cell.levels[cell.levels.length - 1]
          const offsetWorld = offset.copy(cell.position).sub(center).applyMatrix3(linear).length()
          // 個体距離を使う樹冠は世界座標、従来のLODはズーム補正後の距離で判定する。
          const limit = typeof cell.userData.getDistanceLodLimit === 'function'
            ? (cell.userData.getDistanceLodLimit() as number) / zoom : last.distance
          threshold = Math.max(threshold, limit + offsetWorld / zoom)
        }
      }
      // せん断を含む親変換でも、全小区画を包含する半径で判定する。
      lod.levels[1].distance = zoom > 0 ? threshold : Infinity
      const wasVisible = group.visible
      select(camera)
      if (wasVisible && !group.visible) {
        // 次に戻ったときの距離切替状態を、平坦な区画と一致させる。
        for (const cell of cells) cell.update(camera)
      }
    }
    root.add(cacheStaticLodTransforms(lod))
  }
  return root
}

// 共有する形状と材質を維持し、区画ごとのインスタンスだけを破棄する。
export const disposeDistanceLodHierarchy = (root: Group) => {
  root.traverse(object => { if (object instanceof InstancedMesh) object.dispose() })
}
