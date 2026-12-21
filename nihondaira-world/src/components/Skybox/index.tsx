import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BackSide, CircleGeometry, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshBasicMaterial, Quaternion, RepeatWrapping, RGBAFormat, SphereGeometry, SRGBColorSpace, Vector3 } from 'three'
import type { Mesh } from 'three'
import { createSkyPixels, SKY_SUN_DIRECTION } from '../../skyAtmosphere'

export interface SkyboxProps {
  /** 空の半径（ワールド単位） */
  radius?: number
}

const createSkyTexture = () => {
  const texture = new DataTexture(createSkyPixels(), 1024, 512, RGBAFormat)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/** カメラに追従し、地平線から天頂へ色が移る軽量な空ドームです。 */
export const Skybox: React.FC<SkyboxProps> = ({ radius = 3000 }) => {
  const meshRef = useRef<Mesh>(null)
  const { camera } = useThree()
  const cameraPosition = useMemo(() => new Vector3(), [])
  const geometry = useMemo(() => new SphereGeometry(radius, 64, 48), [radius])
  const texture = useMemo(createSkyTexture, [])
  const sunGeometry = useMemo(() => new CircleGeometry(radius * 0.00465, 32), [radius])
  const sunTransform = useMemo(() => {
    const direction = new Vector3(...SKY_SUN_DIRECTION).normalize()
    return {
      position: direction.clone().multiplyScalar(radius * 0.99),
      rotation: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), direction.clone().negate()),
    }
  }, [radius])
  const material = useMemo(() => new MeshBasicMaterial({
    map: texture,
    side: BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  }), [texture])
  const sunMaterial = useMemo(() => new MeshBasicMaterial({
    color: '#fff7e4', side: DoubleSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
  }), [])

  useFrame(() => {
    if (!meshRef.current) return
    camera.getWorldPosition(cameraPosition)
    meshRef.current.position.copy(cameraPosition)
  })

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
    texture.dispose()
    sunGeometry.dispose()
    sunMaterial.dispose()
  }, [geometry, material, texture, sunGeometry, sunMaterial])

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      renderOrder={-1000}
      frustumCulled={false}
      raycast={() => undefined}
    >
      <mesh geometry={sunGeometry} material={sunMaterial} position={sunTransform.position}
        quaternion={sunTransform.rotation} renderOrder={-999} frustumCulled={false} raycast={() => undefined} />
    </mesh>
  )
}
