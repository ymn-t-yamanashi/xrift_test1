import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { MeshBasicMaterial, Vector3, type Group } from 'three'
import { createFujiGeometry, getFujiProjection } from '../fujiLandscape'

export const FujiLandscape = ({ worldRootRef }: { worldRootRef: RefObject<Group | null> }) => {
  const group = useRef<Group>(null)
  const cameraPosition = useMemo(() => new Vector3(), [])
  const geometry = useMemo(createFujiGeometry, [])
  const material = useMemo(() => new MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }), [])
  useFrame(({ camera }) => {
    if (!group.current || !worldRootRef.current) return
    camera.getWorldPosition(cameraPosition)
    worldRootRef.current.worldToLocal(cameraPosition)
    const projection = getFujiProjection(cameraPosition.x, cameraPosition.y, cameraPosition.z)
    group.current.position.set(projection.x, projection.y, projection.z)
    group.current.scale.setScalar(projection.scale)
  })
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])
  return <group ref={group}><mesh geometry={geometry} material={material} dispose={null} /></group>
}
