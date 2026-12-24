import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { DirectionalLight, Group, Object3D, Vector3 } from 'three'
import { getSunShadowAnchor, SUN_OFFSET, SUN_SHADOW_BOUNDS, SUN_SHADOW_SIZE } from '../sunShadow'
import { createSunShadowCache, setSunShadowCacheMode } from '../sunShadowCache'
import { addSceneBeforeRender, isSceneBeforeRenderActive } from '../sceneBeforeRender'

export const SunLight = ({ worldRootRef, shadows = true }: { worldRootRef: RefObject<Group | null>; shadows?: boolean }) => {
  const lightRef = useRef<DirectionalLight>(null)
  const scene = useThree(state => state.scene)
  const target = useMemo(() => new Object3D(), [])
  const scratch = useMemo(() => ({ camera: new Vector3(), anchor: new Vector3(), offset: new Vector3(...SUN_OFFSET) }), [])
  useEffect(() => {
    if (!shadows) return
    const light = lightRef.current
    if (!light) return
    const autoUpdate = light.shadow.autoUpdate
    const needsUpdate = createSunShadowCache()
    light.shadow.autoUpdate = false
    light.shadow.needsUpdate = true
    const remove = addSceneBeforeRender(scene, (...args) => {
      if (scene.userData.xriftRouteWarmupSkipShadowUpdate) return
      if (needsUpdate(scene, light, performance.now(), args[2].layers.mask)) light.shadow.needsUpdate = true
    })
    return () => {
      remove()
      light.shadow.autoUpdate = autoUpdate
      light.shadow.needsUpdate = true
    }
  }, [scene, shadows])
  useFrame(({ camera }) => {
    // 影を使わない描画では光源を固定し、シーン全体の影対象探索を行わない。
    if (!shadows) return
    const light = lightRef.current
    const root = worldRootRef.current
    if (!light || !root) return
    // 描画フックが置き換わった場合は Three.js の影更新へ戻す。
    setSunShadowCacheMode(light.shadow, isSceneBeforeRenderActive(scene))
    camera.getWorldPosition(scratch.camera)
    root.worldToLocal(scratch.camera)
    getSunShadowAnchor(scratch.camera, scratch.anchor)
    target.position.copy(scratch.anchor)
    light.position.copy(scratch.anchor).add(scratch.offset)
  })
  return (
    <>
      <primitive object={target} />
      <directionalLight name="WorldSun" ref={lightRef} target={target} position={[...SUN_OFFSET]} intensity={1.7} castShadow={shadows}
        shadow-bias={-0.0005} shadow-normalBias={0.15}
        shadow-mapSize-width={SUN_SHADOW_SIZE} shadow-mapSize-height={SUN_SHADOW_SIZE}
        shadow-camera-far={140} shadow-camera-left={SUN_SHADOW_BOUNDS.left}
        shadow-camera-right={SUN_SHADOW_BOUNDS.right} shadow-camera-top={SUN_SHADOW_BOUNDS.top}
        shadow-camera-bottom={SUN_SHADOW_BOUNDS.bottom} />
    </>
  )
}
