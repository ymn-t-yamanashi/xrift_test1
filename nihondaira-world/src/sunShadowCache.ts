import { Matrix4, type DirectionalLight, type Material, type Object3D, type Scene } from 'three'

type Caster = Object3D & {
  geometry?: {
    index: { version: number } | null; getAttribute: (name: string) => unknown
    drawRange: { start: number; count: number }; groups: Array<{ start: number; count: number; materialIndex?: number }>
  }
  material?: Material | Material[]
  instanceMatrix?: { version: number }
  count?: number
  isSkinnedMesh?: boolean
  morphTargetInfluences?: number[]
  customDepthMaterial?: Material
  customDistanceMaterial?: Material
}
type Snapshot = {
  matrix: Matrix4; geometry: unknown; count: number | undefined; instanceVersion: number | undefined
  indexVersion: number | undefined; positionVersion: number; normalVersion: number
  index: unknown; position: unknown; normal: unknown; layers: number; frustumCulled: boolean
  drawStart: number; drawCount: number
  groups?: Array<{ start: number; count: number; materialIndex?: number }>
  materialState: string; depthState: string | undefined; distanceState: string | undefined; seen: number
}

// 描画フックが無効なら標準更新へ戻し、切替時は影を再描画する。
export const setSunShadowCacheMode = (shadow: { autoUpdate: boolean; needsUpdate: boolean }, active: boolean) => {
  if (shadow.autoUpdate === active) {
    shadow.autoUpdate = !active
    shadow.needsUpdate = true
  }
}

const attributeVersion = (attribute: unknown) => {
  const a = attribute as { version?: number; data?: { version: number } } | undefined
  return a?.version ?? a?.data?.version ?? 0
}
const sameGroups = (previous: Snapshot['groups'], current: Snapshot['groups']) => {
  if (!previous || !current) return previous === current
  if (previous.length !== current.length) return false
  for (let i = 0; i < previous.length; i++) {
    const a = previous[i], b = current[i]
    if (a.start !== b.start || a.count !== b.count || a.materialIndex !== b.materialIndex) return false
  }
  return true
}
const copyGroups = (groups: Snapshot['groups']) => groups?.map(group => ({ ...group }))
const materialState = (material: Material) => {
  const m = material as Material & {
    map?: { uuid: string; version: number } | null; alphaMap?: { uuid: string; version: number } | null
    displacementMap?: { uuid: string; version: number } | null; displacementScale?: number; displacementBias?: number
  }
  return [m.uuid, m.version, m.visible, m.side, m.shadowSide, m.alphaTest, m.alphaToCoverage, m.opacity, m.map?.uuid, m.map?.version,
    m.alphaMap?.uuid, m.alphaMap?.version, m.displacementMap?.uuid, m.displacementMap?.version,
    m.displacementScale, m.displacementBias].join(',')
}
// 足元の物理揺れより小さい移動は蓄積してから影へ反映する。
const sameCasterMatrix = (a: Matrix4, b: Matrix4) => {
  for (let i = 0; i < 16; i++) {
    const tolerance = i >= 12 && i <= 14 ? 0.005 : 0.00001
    if (Math.abs(a.elements[i] - b.elements[i]) > tolerance) return false
  }
  return true
}

// 変化のない影を再利用する。動的形状と定期更新は常に描画側へ反映する。
export const createSunShadowCache = (refreshMs = 1000) => {
  const casters = new Map<Object3D, Snapshot>()
  const materialStates = new WeakMap<Material, { frame: number; state: string }>()
  const lightMatrix = new Matrix4(), targetMatrix = new Matrix4()
  let frame = 0, lastUpdate = -Infinity, lastLayers = 0, needsResync = false
  const getMaterialState = (material: Material) => {
    let cached = materialStates.get(material)
    if (!cached || cached.frame !== frame) {
      cached = { frame, state: materialState(material) }
      materialStates.set(material, cached)
    }
    return cached.state
  }
  return (scene: Scene, light: DirectionalLight, now: number, cameraLayers = 1) => {
    frame++
    const projectionChanged = lastLayers !== cameraLayers
      || !lightMatrix.equals(light.matrixWorld) || !targetMatrix.equals(light.target.matrixWorld)
    let changed = frame === 1 || now - lastUpdate >= refreshMs || needsResync
    lastLayers = cameraLayers
    lightMatrix.copy(light.matrixWorld); targetMatrix.copy(light.target.matrixWorld)
    if (frame > 1 && projectionChanged) {
      // 光源が動いたフレームは必ず再描画する。静止後に対象の状態を再同期する。
      lastUpdate = now
      needsResync = true
      return true
    }
    changed ||= projectionChanged
    needsResync = false
    let seenCount = 0
    scene.traverseVisible(object => {
      if (!object.castShadow) return
      const caster = object as Caster, geometry = caster.geometry, material = caster.material
      if (!geometry || !material) return
      if (caster.isSkinnedMesh || caster.morphTargetInfluences?.length) changed = true
      seenCount++
      // 通常の単一材質では、各物体の配列と結合文字列を生成しない。
      const surface = Array.isArray(material) ? material.map(getMaterialState).join('|') : getMaterialState(material)
      const depth = caster.customDepthMaterial && getMaterialState(caster.customDepthMaterial)
      const distance = caster.customDistanceMaterial && getMaterialState(caster.customDistanceMaterial)
      const instanceVersion = caster.instanceMatrix?.version, indexVersion = geometry.index?.version
      const index = geometry.index, position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal')
      const groups = Array.isArray(material) ? geometry.groups : undefined
      const positionVersion = attributeVersion(position)
      const normalVersion = attributeVersion(normal)
      const old = casters.get(object)
      if (!old) {
        casters.set(object, { matrix: object.matrixWorld.clone(), geometry, count: caster.count,
          instanceVersion, indexVersion, positionVersion, normalVersion, materialState: surface,
          depthState: depth, distanceState: distance, index, position, normal,
          drawStart: geometry.drawRange.start, drawCount: geometry.drawRange.count,
          groups: copyGroups(groups),
          layers: object.layers.mask, frustumCulled: object.frustumCulled, seen: frame })
        changed = true
      } else {
        if (old.geometry !== geometry || old.count !== caster.count || old.instanceVersion !== instanceVersion
          || old.drawStart !== geometry.drawRange.start || old.drawCount !== geometry.drawRange.count
          || !sameGroups(old.groups, groups)
          || old.index !== index || old.position !== position || old.normal !== normal
          || old.layers !== object.layers.mask || old.frustumCulled !== object.frustumCulled
          || old.indexVersion !== indexVersion || old.positionVersion !== positionVersion || old.normalVersion !== normalVersion
          || old.materialState !== surface || old.depthState !== depth || old.distanceState !== distance
          || !sameCasterMatrix(old.matrix, object.matrixWorld)) {
          changed = true
          old.matrix.copy(object.matrixWorld)
          old.geometry = geometry; old.count = caster.count; old.instanceVersion = instanceVersion
          old.index = index; old.position = position; old.normal = normal
          old.drawStart = geometry.drawRange.start; old.drawCount = geometry.drawRange.count
          old.groups = copyGroups(groups)
          old.layers = object.layers.mask; old.frustumCulled = object.frustumCulled
          old.indexVersion = indexVersion; old.positionVersion = positionVersion; old.normalVersion = normalVersion
          old.materialState = surface; old.depthState = depth; old.distanceState = distance
        }
        old.seen = frame
      }
    })
    if (seenCount !== casters.size) for (const [object, snapshot] of casters) if (snapshot.seen !== frame) {
      casters.delete(object); changed = true
    }
    if (changed) lastUpdate = now
    return changed
  }
}
