import { Matrix4, type Camera, type LOD, type Object3D } from 'three'

const parents = new WeakMap<Object3D, { matrix: Matrix4; version: number }>()

// 同一フレーム内に再描画された場合も親の変換を照合する。
const getParentVersion = (parent: Object3D) => {
  let state = parents.get(parent)
  if (!state) {
    state = { matrix: parent.matrixWorld.clone(), version: 0 }
    parents.set(parent, state)
  } else if (!state.matrix.equals(parent.matrixWorld)) {
    state.matrix.copy(parent.matrixWorld)
    state.version++
  }
  return state.version
}

// 構築後に位置を変えないLOD専用。インスタンス行列や表示状態は引き続き更新できる。
export const cacheStaticLodTransforms = <T extends LOD>(lod: T): T => {
  lod.traverse(object => {
    object.updateMatrix()
    object.matrixAutoUpdate = false
  })
  const update = lod.updateMatrixWorld.bind(lod)
  const updateLod = lod.update.bind(lod)
  let previousParent: Object3D | null = null, previousVersion = -1, worldVersion = 0
  lod.updateMatrixWorld = () => {
    const parent = lod.parent
    const version = parent ? getParentVersion(parent) : 0
    if (previousVersion === version && previousParent === parent && !lod.matrixWorldNeedsUpdate) return
    update(true)
    worldVersion++
    previousParent = parent
    previousVersion = version
  }
  let x = Infinity, y = Infinity, z = Infinity, zoom: number | undefined, lastWorldVersion = -1
  lod.update = camera => {
    const position = camera.matrixWorld.elements
    const cameraZoom = (camera as Camera & { zoom?: number }).zoom
    if (x === position[12] && y === position[13] && z === position[14]
      && zoom === cameraZoom && lastWorldVersion === worldVersion) return
    x = position[12]; y = position[13]; z = position[14]
    zoom = cameraZoom; lastWorldVersion = worldVersion
    updateLod(camera)
  }
  return lod
}
