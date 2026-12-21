import { Matrix4, type DirectionalLight, type Material, type Object3D, type Scene } from 'three'

type Caster = Object3D & {
  geometry?: { index: { version: number } | null; getAttribute: (name: string) => unknown }
  material?: Material | Material[]
  instanceMatrix?: { version: number }
  count?: number
  isSkinnedMesh?: boolean
  morphTargetInfluences?: number[]
  customDepthMaterial?: Material
  customDistanceMaterial?: Material
}
type Snapshot = { matrix: Matrix4; geometry: unknown; state: string; seen: number }

const attributeVersion = (attribute: unknown) => {
  const a = attribute as { version?: number; data?: { version: number } } | undefined
  return a?.version ?? a?.data?.version ?? 0
}
const materialState = (material: Material) => {
  const m = material as Material & {
    map?: { uuid: string; version: number } | null; alphaMap?: { uuid: string; version: number } | null
    displacementMap?: { uuid: string; version: number } | null; displacementScale?: number; displacementBias?: number
  }
  return [m.uuid, m.version, m.side, m.alphaTest, m.opacity, m.map?.uuid, m.map?.version,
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
  let frame = 0, lastUpdate = -Infinity, lastLayers = 0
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
    let changed = frame === 1 || now - lastUpdate >= refreshMs
      || lastLayers !== cameraLayers
      || !lightMatrix.equals(light.matrixWorld) || !targetMatrix.equals(light.target.matrixWorld)
    lastLayers = cameraLayers
    lightMatrix.copy(light.matrixWorld); targetMatrix.copy(light.target.matrixWorld)
    scene.traverseVisible(object => {
      if (!object.castShadow) return
      const caster = object as Caster, geometry = caster.geometry, material = caster.material
      if (!geometry || !material) return
      if (caster.isSkinnedMesh || caster.morphTargetInfluences?.length) changed = true
      const materials = Array.isArray(material) ? material : [material]
      const state = [caster.count, caster.instanceMatrix?.version, geometry.index?.version,
        attributeVersion(geometry.getAttribute('position')), attributeVersion(geometry.getAttribute('normal')),
        ...materials.map(getMaterialState), caster.customDepthMaterial && getMaterialState(caster.customDepthMaterial),
        caster.customDistanceMaterial && getMaterialState(caster.customDistanceMaterial)].join('|')
      const old = casters.get(object)
      if (!old) {
        casters.set(object, { matrix: object.matrixWorld.clone(), geometry, state, seen: frame })
        changed = true
      } else {
        if (old.geometry !== geometry || old.state !== state || !sameCasterMatrix(old.matrix, object.matrixWorld)) {
          changed = true
          old.matrix.copy(object.matrixWorld)
          old.geometry = geometry; old.state = state
        }
        old.seen = frame
      }
    })
    for (const [object, snapshot] of casters) if (snapshot.seen !== frame) {
      casters.delete(object); changed = true
    }
    if (changed) lastUpdate = now
    return changed
  }
}
