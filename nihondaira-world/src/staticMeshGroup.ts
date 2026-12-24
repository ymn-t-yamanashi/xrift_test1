import { Matrix4, type Group } from 'three'

// 固定区画の親は、変換が変わらない間は子孫の行列更新を省く。
export const cacheStaticSubtree = (group: Group) => {
  const update = group.updateMatrixWorld, updateWorld = group.updateWorldMatrix
  const auto = group.matrixAutoUpdate
  if (auto) group.updateMatrix()
  group.matrixAutoUpdate = false
  const previous = new Matrix4(), next = new Matrix4()
  let initialized = false, active = true, changed = false
  const onChildrenChanged = () => { changed = true }
  group.addEventListener('childadded', onChildrenChanged)
  group.addEventListener('childremoved', onChildrenChanged)
  const restore = () => {
    if (!active) return
    active = false
    group.removeEventListener('childadded', onChildrenChanged)
    group.removeEventListener('childremoved', onChildrenChanged)
    group.updateMatrixWorld = update
    group.updateWorldMatrix = updateWorld
    group.matrixAutoUpdate = auto
  }
  group.updateWorldMatrix = function (parents, descendants) {
    initialized = false
    updateWorld.call(this, parents, descendants)
  }
  group.updateMatrixWorld = () => {
    if (changed) { restore(); update.call(group, true); return }
    if (group.parent) next.multiplyMatrices(group.parent.matrixWorld, group.matrix)
    else next.copy(group.matrix)
    if (initialized && previous.equals(next)) return
    initialized = true
    previous.copy(next)
    update.call(group, true)
  }
  return restore
}

// 子が固定メッシュだけの区画群で、親の変換が変わったときだけ行列を更新する。
export const cacheStaticMeshGroup = (group: Group) => {
  if (group.children.some(child => child.children.length > 0)) throw new Error('固定メッシュ区画の構造が不正です')
  const original = group.updateMatrixWorld, originalWorld = group.updateWorldMatrix
  const auto = group.matrixAutoUpdate
  const children = group.children.map(child => ({ child, auto: child.matrixAutoUpdate }))
  if (auto) group.updateMatrix()
  group.matrixAutoUpdate = false
  for (const entry of children) {
    if (entry.auto) entry.child.updateMatrix()
    entry.child.matrixAutoUpdate = false
  }
  group.updateWorldMatrix(true, true)
  const previous = new Matrix4(), next = new Matrix4()
  let initialized = false, active = true, changed = false
  const onChildrenChanged = () => { changed = true }
  group.addEventListener('childadded', onChildrenChanged)
  group.addEventListener('childremoved', onChildrenChanged)
  for (const { child } of children) {
    child.addEventListener('childadded', onChildrenChanged)
    child.addEventListener('childremoved', onChildrenChanged)
  }
  const restore = () => {
    if (!active) return
    active = false
    group.removeEventListener('childadded', onChildrenChanged)
    group.removeEventListener('childremoved', onChildrenChanged)
    for (const { child } of children) {
      child.removeEventListener('childadded', onChildrenChanged)
      child.removeEventListener('childremoved', onChildrenChanged)
    }
    group.updateMatrixWorld = original
    group.updateWorldMatrix = originalWorld
    group.matrixAutoUpdate = auto
    for (const entry of children) entry.child.matrixAutoUpdate = entry.auto
  }
  group.updateWorldMatrix = function (parents, descendants) {
    initialized = false
    originalWorld.call(this, parents, descendants)
  }
  group.updateMatrixWorld = () => {
    if (changed) { restore(); original.call(group, true); return }
    if (group.parent) next.multiplyMatrices(group.parent.matrixWorld, group.matrix)
    else next.copy(group.matrix)
    if (initialized && previous.equals(next)) return
    initialized = true; previous.copy(next); group.matrixWorld.copy(next)
    group.matrixWorldNeedsUpdate = false
    for (const { child } of children) {
      child.matrixWorld.multiplyMatrices(group.matrixWorld, child.matrix)
      child.matrixWorldNeedsUpdate = false
    }
  }
  return restore
}
