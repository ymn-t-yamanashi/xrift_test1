import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type RefObject } from 'react'
import { DirectionalLight, Group, Object3D, Vector3 } from 'three'
import { getSunShadowAnchor, SUN_OFFSET, SUN_SHADOW_BOUNDS, SUN_SHADOW_SIZE } from '../sunShadow'

export const SunLight = ({ worldRootRef }: { worldRootRef: RefObject<Group | null> }) => {
  const lightRef = useRef<DirectionalLight>(null)
  const target = useMemo(() => new Object3D(), [])
  const scratch = useMemo(() => ({ camera: new Vector3(), anchor: new Vector3(), offset: new Vector3(...SUN_OFFSET) }), [])
  useFrame(({ camera }) => {
    const light = lightRef.current
    const root = worldRootRef.current
    if (!light || !root) return
    camera.getWorldPosition(scratch.camera)
    root.worldToLocal(scratch.camera)
    getSunShadowAnchor(scratch.camera, scratch.anchor)
    target.position.copy(scratch.anchor)
    light.position.copy(scratch.anchor).add(scratch.offset)
  })
  return (
    <>
      <primitive object={target} />
      <directionalLight name="WorldSun" ref={lightRef} target={target} position={[...SUN_OFFSET]} intensity={1.7} castShadow
        shadow-bias={-0.0005} shadow-normalBias={0.15}
        shadow-mapSize-width={SUN_SHADOW_SIZE} shadow-mapSize-height={SUN_SHADOW_SIZE}
        shadow-camera-far={140} shadow-camera-left={SUN_SHADOW_BOUNDS.left}
        shadow-camera-right={SUN_SHADOW_BOUNDS.right} shadow-camera-top={SUN_SHADOW_BOUNDS.top}
        shadow-camera-bottom={SUN_SHADOW_BOUNDS.bottom} />
    </>
  )
}
