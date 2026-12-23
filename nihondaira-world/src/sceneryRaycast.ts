import type { Group, Raycaster, Intersection, Object3D } from 'three'

// 静的な景観には操作・把持対象を入れない。対象レイヤーの探索だけ子孫への走査を省く。
export const pruneSceneryInteractionRaycasts = (group: Group, interactionLayers: readonly number[]) => {
  const previousMask = group.layers.mask
  const previousRaycast = group.raycast
  const masks = interactionLayers.map(layer => 1 << layer)
  for (const layer of interactionLayers) group.layers.enable(layer)
  group.raycast = function (raycaster: Raycaster, intersections: Intersection<Object3D>[]) {
    if (masks.includes(raycaster.layers.mask)) return false
    return previousRaycast.call(this, raycaster, intersections)
  }
  return () => {
    group.layers.mask = previousMask
    group.raycast = previousRaycast
  }
}
