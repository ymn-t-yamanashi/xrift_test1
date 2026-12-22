import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, Group, Quaternion, SRGBColorSpace, Vector3 } from 'three'
import type { WorldProps } from './World'

type Stage = 'starting' | 'loading' | 'building' | 'ready' | 'error'
const stages: Record<Stage, { percent: number; label: string }> = {
  starting: { percent: 0, label: '読み込みを準備しています' },
  loading: { percent: 35, label: 'ワールドデータを読み込んでいます' },
  building: { percent: 75, label: '地形と景観を配置しています' },
  ready: { percent: 100, label: '準備ができました' },
  error: { percent: 0, label: 'ワールドを読み込めませんでした' },
}

// 視点に追従する板を使い、PCとXRの両方で表示する。
function LoadingDisplay({ stage }: { stage: Stage }) {
  const panel = useRef<Group>(null)
  const scratch = useMemo(() => ({
    position: new Vector3(), rotation: new Quaternion(), offset: new Vector3(),
  }), [])
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 300
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('読み込み画面を作成できません')
    const { percent, label } = stages[stage]
    ctx.fillStyle = '#172b29'
    ctx.fillRect(0, 0, 1024, 300)
    ctx.fillStyle = '#dceae0'
    ctx.font = 'bold 42px sans-serif'
    ctx.fillText('日本平パークウェイ', 48, 66)
    ctx.font = '28px sans-serif'
    ctx.fillText(label, 48, 132)
    ctx.fillStyle = '#415854'
    ctx.fillRect(48, 174, 790, 20)
    ctx.fillStyle = '#a7d6a2'
    ctx.fillRect(48, 174, 790 * percent / 100, 20)
    ctx.font = 'bold 32px sans-serif'
    ctx.fillStyle = '#dceae0'
    ctx.fillText(`${percent}%`, 860, 196)
    ctx.font = '22px sans-serif'
    ctx.fillStyle = '#a9bdb4'
    ctx.fillText('読み込み段階の目安', 48, 252)
    const result = new CanvasTexture(canvas)
    result.colorSpace = SRGBColorSpace
    return result
  }, [stage])
  useEffect(() => () => texture.dispose(), [texture])
  useFrame(({ camera }) => {
    if (!panel.current) return
    camera.getWorldPosition(scratch.position)
    camera.getWorldQuaternion(scratch.rotation)
    scratch.offset.set(0, 0, -2).applyQuaternion(scratch.rotation)
    panel.current.position.copy(scratch.position).add(scratch.offset)
    panel.current.quaternion.copy(scratch.rotation)
    const viewWidth = 4 / camera.projectionMatrix.elements[0]
    panel.current.scale.setScalar(Math.min(1, viewWidth * 0.48 / 1.8))
  })
  return (
    <group ref={panel}>
      <mesh renderOrder={100000} frustumCulled={false}>
        <planeGeometry args={[1.8, 1.8 * 300 / 1024]} />
        <meshBasicMaterial map={texture} depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

class WorldLoadBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onError() }
  render() { return this.state.failed ? null : this.props.children }
}

function MountedWorld({ world: Scene, onReady, ...props }: WorldProps & {
  world: React.ComponentType<WorldProps>; onReady: () => void
}) {
  useEffect(onReady, [onReady])
  return <Scene {...props} />
}

export function World(props: WorldProps) {
  const [stage, setStage] = useState<Stage>('starting')
  const [scene, setScene] = useState<React.ComponentType<WorldProps> | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const pendingScene = useRef<React.ComponentType<WorldProps> | null>(null)
  const frames = useRef(0)
  const readyTime = useRef(0)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  const ready = useCallback(() => {
    readyTime.current = 0
    setStage('ready')
  }, [])
  const fail = useCallback(() => setStage('error'), [])
  useFrame((_, delta) => {
    if (stage === 'starting' && ++frames.current >= 2) setStage('loading')
    if (stage === 'building' && pendingScene.current && ++frames.current >= 3) {
      const nextScene = pendingScene.current
      pendingScene.current = null
      setScene(() => nextScene)
    }
    if (stage === 'ready' && !dismissed) {
      readyTime.current += Math.min(delta, 0.1)
      if (readyTime.current >= 0.35) setDismissed(true)
    }
  })
  useEffect(() => {
    if (stage !== 'loading') return
    let active = true
    import('./World').then(module => {
      if (!active || !alive.current) return
      pendingScene.current = module.World
      frames.current = 0
      setStage('building')
    }).catch(() => { if (active && alive.current) fail() })
    return () => { active = false }
  }, [stage, fail])
  return (
    <>
      {scene && <WorldLoadBoundary onError={fail}><MountedWorld world={scene} onReady={ready} {...props} /></WorldLoadBoundary>}
      {!dismissed && <LoadingDisplay stage={stage} />}
    </>
  )
}
