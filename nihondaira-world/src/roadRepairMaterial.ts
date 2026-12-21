import { MeshStandardMaterial, type Texture } from 'three'

// 補修材、目地、ひびで反射の粗さを変え、舗装と同じ画像を共有する。
export const applyRoadRepairRoughness = (shader: { vertexShader: string; fragmentShader: string }) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
attribute float damageRoughness;
varying float vDamageRoughness;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
vDamageRoughness = damageRoughness;`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
varying float vDamageRoughness;`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * vDamageRoughness, 0.0, 1.0);`)
}

export const createRoadRepairMaterial = (map: Texture, normalMap: Texture, roughnessMap: Texture) => {
  const material = new MeshStandardMaterial({
    map, normalMap, roughnessMap, vertexColors: true, roughness: 0.95, metalness: 0.05,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
  material.onBeforeCompile = applyRoadRepairRoughness
  return material
}
