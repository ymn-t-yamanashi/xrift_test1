import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BackSide, Color, Float32BufferAttribute, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three'
import type { Mesh } from 'three'

export interface SkyboxProps {
  /** 空の半径（ワールド単位） */
  radius?: number
}

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

const createSkyGeometry = (radius: number) => {
  const geometry = new SphereGeometry(radius, 64, 48)
  const positions = geometry.getAttribute('position')
  const colors = new Float32Array(positions.count * 3)
  const zenith = new Color('#76a9d7')
  const horizon = new Color('#d8e4e9')
  const lowerSky = new Color('#71838a')

  for (let index = 0; index < positions.count; index += 1) {
    const elevation = positions.getY(index) / radius
    const color = elevation >= 0
      ? horizon.clone().lerp(zenith, smoothstep(0, 0.92, elevation))
      : lowerSky.clone().lerp(horizon, smoothstep(-0.32, 0, elevation))
    color.toArray(colors, index * 3)
  }

  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

/** カメラに追従し、地平線から天頂へ色が移る軽量な空ドームです。 */
export const Skybox: React.FC<SkyboxProps> = ({ radius = 3000 }) => {
  const meshRef = useRef<Mesh>(null)
  const { camera } = useThree()
  const cameraPosition = useMemo(() => new Vector3(), [])
  const geometry = useMemo(() => createSkyGeometry(radius), [radius])
  const material = useMemo(() => new MeshBasicMaterial({
    vertexColors: true,
    side: BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  }), [])

  useFrame(() => {
    if (!meshRef.current) return
    camera.getWorldPosition(cameraPosition)
    meshRef.current.position.copy(cameraPosition)
  })

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      renderOrder={-1000}
      frustumCulled={false}
      raycast={() => undefined}
    />
  )
}
