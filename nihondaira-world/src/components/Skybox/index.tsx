import { BackSide } from 'three'

export interface SkyboxProps {
  /** skyboxのサイズ（半径） */
  radius?: number
}

/**
 * Skyboxコンポーネント
 * 外部アセットに依存しない技術検証用の空を表示します。
 */
export const Skybox: React.FC<SkyboxProps> = ({ radius = 500 }) => {
  return (
    <mesh>
      <sphereGeometry args={[radius, 60, 40]} />
      <meshBasicMaterial color="#9cccf2" side={BackSide} />
    </mesh>
  )
}
