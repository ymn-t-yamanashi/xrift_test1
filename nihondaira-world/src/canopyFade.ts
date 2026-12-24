import { Material, MeshDepthMaterial, MeshDistanceMaterial, RGBADepthPacking, type MeshBasicMaterial, type Vector3 } from 'three'
import { configureTreeBillboard, getTreeBillboardCamera } from './treeBillboard'

export const CANOPY_DETAIL_FADE_HALF_WIDTH = 3
export const CANOPY_FAR_FADE_HALF_WIDTH = 12
export const CANOPY_DETAIL_DISTANCE = 18
type FadeRole = 'detail' | 'near' | 'far'

// 距離帯で両方の形状を描き、同じ画素を相補的に割り当てる。
const configureFade = (target: Material, role: FadeRole, camera: Vector3, farDistance: number, anchorHeight: number, hasDetail: boolean, maxDistance?: number, endFadeWidth = CANOPY_FAR_FADE_HALF_WIDTH, detailDistance = CANOPY_DETAIL_DISTANCE, localDistance = false) => {
  const previous = target.onBeforeCompile, previousKey = target.customProgramCacheKey()
  const detailStart = detailDistance - CANOPY_DETAIL_FADE_HALF_WIDTH
  const detailEnd = detailDistance + CANOPY_DETAIL_FADE_HALF_WIDTH
  const farStart = farDistance - CANOPY_FAR_FADE_HALF_WIDTH
  const farEnd = farDistance + CANOPY_FAR_FADE_HALF_WIDTH
  const glNumber = (n: number) => Number.isInteger(n) ? n.toFixed(1) : String(n)
  const noise = 'fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))'
  target.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer)
    shader.uniforms.uCanopyCamera = { value: camera }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCanopyCamera;\nvarying float vCanopyDistance;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 canopyAnchor = ${localDistance ? '' : 'modelMatrix * '}instanceMatrix * vec4(0.0, ${glNumber(anchorHeight)}, 0.0, 1.0);
        vCanopyDistance = distance(uCanopyCamera, canopyAnchor.xyz);`)
    const mask = role === 'detail'
      ? `if (vCanopyDistance >= ${glNumber(detailEnd)}) discard;
        if (vCanopyDistance > ${glNumber(detailStart)} &&
          canopyNoise() < smoothstep(${glNumber(detailStart)}, ${glNumber(detailEnd)}, vCanopyDistance)) discard;`
      : role === 'near'
        ? `${hasDetail ? `if (vCanopyDistance <= ${glNumber(detailStart)}) discard;
        if (vCanopyDistance < ${glNumber(detailEnd)} &&
          canopyNoise() >= smoothstep(${glNumber(detailStart)}, ${glNumber(detailEnd)}, vCanopyDistance)) discard;` : ''}
        if (vCanopyDistance >= ${glNumber(farEnd)}) discard;
        if (vCanopyDistance > ${glNumber(farStart)} &&
          canopyNoise() < smoothstep(${glNumber(farStart)}, ${glNumber(farEnd)}, vCanopyDistance)) discard;`
        : `if (vCanopyDistance <= ${glNumber(farStart)}) discard;
        if (vCanopyDistance < ${glNumber(farEnd)} &&
          canopyNoise() >= smoothstep(${glNumber(farStart)}, ${glNumber(farEnd)}, vCanopyDistance)) discard;
        ${maxDistance === undefined ? '' : `if (vCanopyDistance >= ${glNumber(maxDistance)}) discard;
        if (vCanopyDistance > ${glNumber(maxDistance - endFadeWidth)} &&
          canopyNoise() < smoothstep(${glNumber(maxDistance - endFadeWidth)}, ${glNumber(maxDistance)}, vCanopyDistance)) discard;`}`
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vCanopyDistance;
        float canopyNoise() { return ${noise}; }`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        ${mask}`)
  }
  target.customProgramCacheKey = () => `canopy-fade-${role}-${farDistance}-${anchorHeight}-${hasDetail}-${maxDistance}-${endFadeWidth}-${detailDistance}-${localDistance}-${previousKey}`
  return target
}

export const createCanopyFadeMaterials = (
  detail: Material, near: Material, far: Material, camera: Vector3, farDistance: number, hasDetail = true, maxDistance?: number, anchorHeight = hasDetail ? 2.6 : 0, endFadeWidth = CANOPY_FAR_FADE_HALF_WIDTH, detailDistance = CANOPY_DETAIL_DISTANCE, localDistance = false,
) => {
  if (!Number.isFinite(farDistance) || farDistance <= (hasDetail ? detailDistance + CANOPY_FAR_FADE_HALF_WIDTH + CANOPY_DETAIL_FADE_HALF_WIDTH : CANOPY_FAR_FADE_HALF_WIDTH)
    || !Number.isFinite(detailDistance) || detailDistance <= CANOPY_DETAIL_FADE_HALF_WIDTH || !Number.isFinite(anchorHeight) || !Number.isFinite(endFadeWidth) || endFadeWidth <= 0
    || (maxDistance !== undefined && (!Number.isFinite(maxDistance) || maxDistance - endFadeWidth < farDistance + CANOPY_FAR_FADE_HALF_WIDTH)))
    throw new RangeError('樹冠の距離が不正です')
  const make = (base: Material, role: FadeRole) => {
    const billboardCamera = role === 'far' ? getTreeBillboardCamera(base) : undefined
    const surface = base.clone()
    // Three.js の clone は独自シェーダー処理を引き継がない。
    const baseKey = base.customProgramCacheKey()
    surface.onBeforeCompile = base.onBeforeCompile
    surface.customProgramCacheKey = () => baseKey
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), distance = new MeshDistanceMaterial()
    if (billboardCamera) {
      const billboard = base as MeshBasicMaterial
      depth.map = distance.map = billboard.map
      depth.alphaTest = distance.alphaTest = billboard.alphaTest
      configureTreeBillboard(depth, billboardCamera); configureTreeBillboard(distance, billboardCamera)
    }
    const configure = (material: Material) => configureFade(material, role, camera, farDistance, anchorHeight, hasDetail, maxDistance, endFadeWidth, detailDistance, localDistance)
    return { surface: configure(surface), depth: configure(depth), distance: configure(distance) }
  }
  return { detail: make(detail, 'detail'), near: make(near, 'near'), far: make(far, 'far'), farDistance, hasDetail, anchorHeight, maxDistance, detailDistance }
}

export type CanopyFadeMaterials = ReturnType<typeof createCanopyFadeMaterials>

export const disposeCanopyFadeMaterials = (materials: CanopyFadeMaterials) => {
  for (const role of [materials.detail, materials.near, materials.far]) {
    role.surface.dispose(); role.depth.dispose(); role.distance.dispose()
  }
}

// 0は非表示、1は詳細、2は中距離、4は遠景。移行帯では複数の形状を描く。
export const getCanopyFadeMask = (distance: number, farDistance: number, hasDetail = true, maxDistance?: number, detailDistance = CANOPY_DETAIL_DISTANCE) =>
  maxDistance !== undefined && distance >= maxDistance ? 0 :
    (hasDetail && distance <= detailDistance + CANOPY_DETAIL_FADE_HALF_WIDTH ? 1 : 0)
    | ((!hasDetail || distance >= detailDistance - CANOPY_DETAIL_FADE_HALF_WIDTH)
      && distance <= farDistance + CANOPY_FAR_FADE_HALF_WIDTH ? 2 : 0)
    | (distance >= farDistance - CANOPY_FAR_FADE_HALF_WIDTH ? 4 : 0)
