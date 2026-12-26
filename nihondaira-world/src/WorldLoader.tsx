import { Component, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CanvasTexture, Group, Mesh, Quaternion, SRGBColorSpace, Vector3, Vector4, type Camera } from 'three'
import type { LoadedWorldProps, WorldProps } from './World'
import { createInitialRouteWarmupSamples } from './routeWarmup'

type Stage = 'starting' | 'loading' | 'building' | 'prewarming' | 'ready' | 'error'
type LoaderFailure = { stage: Stage; source: string; message: string; occurredAt: number }
const DEFAULT_WORLD_POSITION: [number, number, number] = [0, 0, 0]
const stages: Record<Stage, { progressTarget: number; progressRate: number; label: string }> = {
  starting: { progressTarget: 8, progressRate: 24, label: '読み込みを準備しています' },
  loading: { progressTarget: 35, progressRate: 45, label: 'ワールドデータを読み込んでいます' },
  building: { progressTarget: 89, progressRate: 19, label: '地形と景観を配置しています' },
  prewarming: { progressTarget: 99, progressRate: 70, label: '道路と飛行の描画を準備しています' },
  ready: { progressTarget: 100, progressRate: 0, label: '準備ができました' },
  error: { progressTarget: 0, progressRate: 0, label: 'ワールドを読み込めませんでした' },
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const characters = Array.from(text)
  const lines: string[] = []
  let line = ''
  for (const character of characters) {
    if (line && ctx.measureText(line + character).width > maxWidth) {
      lines.push(line)
      line = character
    } else {
      line += character
    }
  }
  if (line) lines.push(line)
  if (lines.length <= maxLines) return lines
  const visible = lines.slice(0, maxLines)
  let last = visible[maxLines - 1]
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1)
  visible[maxLines - 1] = `${last}…`
  return visible
}

type RouteWarmupSample = { position: Vector3; target: Vector3 }

function RouteWarmup({ root, position = DEFAULT_WORLD_POSITION, scale = 1, initialFocusDistanceMeters, onComplete }: {
  root: { current: Group | null }; position?: [number, number, number]; scale?: number
  initialFocusDistanceMeters?: number
  onComplete: () => void
}) {
  const samples = useRef<RouteWarmupSample[] | null>(null)
  const sampleIndex = useRef(0)
  const active = useRef(true)
  const initialViewReady = useRef(false)
  const warmupStartedAt = useRef<number | null>(null)
  const sampleRenderMs = useRef<number[]>([])
  const sampleGapMs = useRef<number[]>([])
  const lastSampleRenderedAt = useRef<number | null>(null)
  const shaderCompileStarted = useRef(false)
  const shaderCompileReady = useRef(false)
  const shaderCompileTiming = useRef<{
    callMs: number; waitMs: number; materialCount: number; trackedProgramCount: number
    skippedProgramCount: number; pendingProgramCount: number; parallelCompile: boolean
  } | null>(null)
  const scene = useThree(state => state.scene)
  const renderer = useThree(state => state.gl)
  const camera = useThree(state => state.camera)
  const initialPose = useRef<{
    camera: Camera; parent: Camera['parent']; position: Vector3; quaternion: Quaternion
    worldPosition: Vector3; worldQuaternion: Quaternion
  } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [offsetX, offsetY, offsetZ] = position

  const restoreCamera = useCallback((camera: Camera) => {
    const pose = initialPose.current
    if (!pose) return
    if (camera.parent === pose.parent) {
      camera.position.copy(pose.position)
      camera.quaternion.copy(pose.quaternion)
    } else {
      const position = pose.worldPosition.clone()
      const quaternion = pose.worldQuaternion.clone()
      if (camera.parent) {
        camera.parent.updateWorldMatrix(true, false)
        camera.position.copy(camera.parent.worldToLocal(position))
        const parentQuaternion = camera.parent.getWorldQuaternion(new Quaternion()).invert()
        camera.quaternion.copy(parentQuaternion.multiply(quaternion))
      } else {
        camera.position.copy(position)
        camera.quaternion.copy(quaternion)
      }
    }
    camera.updateMatrixWorld()
  }, [])
  const recordWarmup = useCallback((fallback?: { source: string; message?: string }) => {
    scene.userData.xriftRouteWarmup = {
      status: fallback ? 'fallback' : 'complete',
      fallback,
      sampleCount: samples.current?.length ?? 0,
      renderedSamples: sampleRenderMs.current.length,
      durationMs: warmupStartedAt.current === null ? 0 : performance.now() - warmupStartedAt.current,
      sampleRenderMs: [...sampleRenderMs.current],
      sampleGapMs: [...sampleGapMs.current],
      shaderCompile: shaderCompileTiming.current,
    }
  }, [scene])
  const finishFallback = useCallback((source: string, error?: unknown, fallbackCamera: Camera = camera) => {
    if (!active.current) return
    const message = error instanceof Error ? `${error.name}: ${error.message}`
      : error === undefined ? undefined : String(error)
    restoreCamera(fallbackCamera)
    if (root.current) root.current.visible = true
    scene.userData.xriftRouteWarmupSkipShadowUpdate = false
    recordWarmup({ source, message })
    active.current = false
    console.warn('初期ルートの事前描画を省略してワールド表示を続けます', { source, message })
    onComplete()
  }, [camera, onComplete, recordWarmup, restoreCamera, root])
  useEffect(() => {
    let current = true
    void Promise.all([import('./roadGeometry'), import('./route')]).then(([road, route]) => {
      if (!current || !active.current) return
      const focusDistanceMeters = Number.isFinite(initialFocusDistanceMeters)
        ? initialFocusDistanceMeters! : route.SPAWN_DISTANCE_METERS
      samples.current = createInitialRouteWarmupSamples(
        route.COURSE_START_DISTANCE_METERS, route.COURSE_END_DISTANCE_METERS, focusDistanceMeters,
      ).map(({ distanceMeters, eyeHeight }) => {
        const point = road.getRoadRenderPointAtDistance(distanceMeters)
        const ahead = road.getRoadRenderPointAtDistance(
          Math.min(route.COURSE_END_DISTANCE_METERS, distanceMeters + 18),
        )
        return {
          position: new Vector3(offsetX + point.x * scale, offsetY + (point.y + eyeHeight) * scale,
            offsetZ + point.z * scale),
          target: new Vector3(offsetX + ahead.x * scale,
            offsetY + (ahead.y + eyeHeight - 0.25) * scale, offsetZ + ahead.z * scale),
        }
      })
      setLoaded(true)
    }).catch(error => {
      if (!current) return
      finishFallback('初期ルート読み込み', error)
    })
    return () => { current = false }
  }, [finishFallback, initialFocusDistanceMeters, offsetX, offsetY, offsetZ, scale])
  useEffect(() => {
    const world = root.current
    if (!active.current || !loaded || !world || shaderCompileStarted.current) return
    shaderCompileStarted.current = true
    const visible = world.visible
    world.visible = true
    const startedAt = performance.now()
    let cancelled = false
    try {
      const materials = renderer.compile(world, camera, scene)
      const callMs = performance.now() - startedAt
      const parallelCompile = renderer.extensions.has('KHR_parallel_shader_compile')
      if (parallelCompile) renderer.getContext().flush()
      const programs = [...materials].flatMap(material => {
        const properties = renderer.properties.get(material) as {
          currentProgram?: { isReady?: () => boolean }
        }
        return typeof properties.currentProgram?.isReady === 'function' ? [properties.currentProgram] : []
      })
      const waitStartedAt = performance.now()
      const finishCompile = (pendingProgramCount: number) => {
        shaderCompileTiming.current = {
          callMs, waitMs: performance.now() - waitStartedAt, materialCount: materials.size,
          trackedProgramCount: programs.length, skippedProgramCount: materials.size - programs.length,
          pendingProgramCount, parallelCompile,
        }
        shaderCompileReady.current = true
      }
      if (!parallelCompile || programs.length === 0) {
        finishCompile(0)
      } else {
        const checkReady = () => {
          if (cancelled) return
          const pendingProgramCount = programs.filter(program => program.isReady?.() !== true).length
          if (pendingProgramCount === 0 || performance.now() - waitStartedAt >= 3000) {
            finishCompile(pendingProgramCount)
            return
          }
          window.requestAnimationFrame(checkReady)
        }
        window.requestAnimationFrame(checkReady)
      }
    } catch (error) {
      world.visible = visible
      finishFallback('初期シェーダー準備', error)
      return
    }
    world.visible = visible
    return () => {
      cancelled = true
      shaderCompileStarted.current = false
    }
  }, [camera, finishFallback, loaded, renderer, root, scene])
  useEffect(() => {
    // React StrictMode can replay effects after a warm-up frame has started.
    return () => {
      const pose = initialPose.current
      if (!active.current || !pose) return
      restoreCamera(pose.camera)
      if (root.current) root.current.visible = true
    }
  }, [restoreCamera, root])
  const finish = useCallback((camera: Camera) => {
    if (!active.current) return
    restoreCamera(camera)
    if (root.current) root.current.visible = true
    recordWarmup()
    active.current = false
    onComplete()
  }, [onComplete, recordWarmup, restoreCamera, root])

  // LOD判定より前に視点を移す。通常描画の優先度は奪わない。
  useFrame(({ camera, gl, scene }) => {
    scene.userData.xriftRouteWarmupSkipShadowUpdate = false
    if (!active.current) return
    if (warmupStartedAt.current === null) warmupStartedAt.current = performance.now()
    if (performance.now() - warmupStartedAt.current >= 8000) {
      finishFallback('ウォームアップ時間超過', new Error('初期ルートの事前描画が8秒を超えました'), camera)
      return
    }
    if (!shaderCompileReady.current) return
    if (initialPose.current && initialPose.current.camera !== camera) {
      finish(initialPose.current.camera)
      return
    }
    if (gl.xr.isPresenting) { finish(camera); return }
    if (!loaded || !samples.current) return
    if (!initialPose.current) initialPose.current = {
      camera, parent: camera.parent,
      position: camera.position.clone(), quaternion: camera.quaternion.clone(),
      worldPosition: camera.getWorldPosition(new Vector3()),
      worldQuaternion: camera.getWorldQuaternion(new Quaternion()),
    }
    const sample = samples.current[sampleIndex.current]
    if (!sample) {
      restoreCamera(camera)
      initialViewReady.current = true
      if (root.current) root.current.visible = true
      return
    }
    const localPosition = sample.position.clone()
    if (camera.parent) {
      camera.parent.updateWorldMatrix(true, false)
      camera.parent.worldToLocal(localPosition)
    }
    camera.position.copy(localPosition)
    camera.lookAt(sample.target)
    camera.updateMatrixWorld()
    if (root.current) root.current.visible = true
  }, -101)

  // 既定framebufferを1px scissorで描き、本番と同じ出力設定を保ちながらピクセル処理を絞る。
  useFrame(({ camera, gl, scene }) => {
    if (!active.current || !loaded || !samples.current) return
    if (!shaderCompileReady.current) return
    if (gl.xr.isPresenting) { finish(camera); return }
    const finalInitialView = initialViewReady.current && sampleIndex.current >= samples.current.length
    if (sampleIndex.current >= samples.current.length && !finalInitialView) return
    if (sampleIndex.current > 0 && !finalInitialView) {
      scene.userData.xriftRouteWarmupSkipShadowUpdate = true
    }
    const renderStartedAt = performance.now()
    if (lastSampleRenderedAt.current !== null) sampleGapMs.current.push(renderStartedAt - lastSampleRenderedAt.current)
    const viewport = gl.getViewport(new Vector4())
    const scissor = gl.getScissor(new Vector4())
    const scissorTest = gl.getScissorTest()
    const renderTarget = gl.getRenderTarget()
    let failed = false
    let renderError: unknown
    try {
      gl.setRenderTarget(null)
      gl.setScissor(0, 0, 1, 1)
      gl.setScissorTest(true)
      gl.render(scene, camera)
    } catch (error) {
      console.error('初期ルートの描画に失敗しました', error)
      failed = true
      renderError = error
    } finally {
      gl.setRenderTarget(renderTarget)
      gl.setViewport(viewport)
      gl.setScissor(scissor)
      gl.setScissorTest(scissorTest)
    }
    // Keep the real view and the world visible while a 1px route sample warms shaders.
    if (!failed) restoreCamera(camera)
    const renderCompletedAt = performance.now()
    sampleRenderMs.current.push(renderCompletedAt - renderStartedAt)
    lastSampleRenderedAt.current = renderCompletedAt
    if (failed) {
      scene.userData.xriftRouteWarmupSkipShadowUpdate = false
      finishFallback('初期ルート描画', renderError, camera)
      return
    }
    // 同フレームのローディング画面描画で、影mapを重複更新しない。
    scene.userData.xriftRouteWarmupSkipShadowUpdate = true
    queueMicrotask(() => { scene.userData.xriftRouteWarmupSkipShadowUpdate = false })
    if (finalInitialView) {
      recordWarmup()
      active.current = false
      onComplete()
    } else {
      sampleIndex.current += 1
    }
  }, 0)

  return null
}

// 視点に追従する板を使い、PCとXRの両方で表示する。
function LoadingDisplay({ stage, failure }: { stage: Stage; failure: LoaderFailure | null }) {
  const panel = useRef<Group>(null)
  const scratch = useMemo(() => ({
    position: new Vector3(), rotation: new Quaternion(), offset: new Vector3(),
  }), [])
  const panelHeight = stage === 'error' ? 420 : 300
  const progress = useRef(0)
  const progressStage = useRef(stage)
  const progressStageStartedAt = useRef(performance.now())
  const progressStageStart = useRef(0)
  const lastTextureUpdateAt = useRef(0)
  const progressFill = useRef<Mesh>(null)
  const lastDrawnPercent = useRef(-1)
  const lastDrawnStage = useRef<Stage | null>(null)
  const lastDrawnFailure = useRef<LoaderFailure | null>(null)
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = panelHeight
    const result = new CanvasTexture(canvas)
    result.colorSpace = SRGBColorSpace
    return result
  }, [panelHeight])
  useEffect(() => () => texture.dispose(), [texture])
  useFrame(({ camera }) => {
    const now = performance.now()
    if (progressStage.current !== stage) {
      progressStage.current = stage
      progressStageStartedAt.current = now
      progressStageStart.current = progress.current
    }
    const stageProgress = stages[stage]
    const elapsedSeconds = (now - progressStageStartedAt.current) / 1000
    const progressRate = stage === 'ready'
      ? Math.max(0, 100 - progressStageStart.current) / 0.28 : stageProgress.progressRate
    progress.current = stage === 'error' ? 0
      : Math.min(stageProgress.progressTarget, progressStageStart.current + elapsedSeconds * progressRate)
    const percent = stage === 'ready' && progress.current >= 100 ? 100 : Math.floor(progress.current / 5) * 5
    const fill = Math.max(0, Math.min(1, progress.current / 100))
    if (progressFill.current) {
      const width = 790 * 1.8 / 1024
      progressFill.current.scale.x = fill
      progressFill.current.position.x = (48 - 512) * 1.8 / 1024 + width * fill / 2
    }
    const contentChanged = stage !== lastDrawnStage.current || failure !== lastDrawnFailure.current
      || percent !== lastDrawnPercent.current
    // 数字と背景の転送は4Hzまでに抑え、バー本体は軽い変形で毎フレーム動かす。
    const shouldRedraw = contentChanged
      && (lastTextureUpdateAt.current === 0 || now - lastTextureUpdateAt.current >= 250 || stage === 'error')
    if (shouldRedraw) {
      const canvas = texture.image as HTMLCanvasElement
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('読み込み画面を作成できません')
      const { label } = stageProgress
      ctx.clearRect(0, 0, canvas.width, panelHeight)
      ctx.fillStyle = '#172b29'
      ctx.fillRect(0, 0, 1024, panelHeight)
      ctx.fillStyle = '#dceae0'
      ctx.font = 'bold 42px sans-serif'
      ctx.fillText('日本平パークウェイ', 48, 66)
      ctx.font = '28px sans-serif'
      ctx.fillText(label, 48, 132)
      ctx.fillStyle = '#415854'
      ctx.fillRect(48, 174, 790, 20)
      ctx.font = 'bold 32px sans-serif'
      ctx.fillStyle = '#dceae0'
      ctx.fillText(`${percent}%`, 860, 196)
      ctx.font = '22px sans-serif'
      ctx.fillStyle = '#a9bdb4'
      ctx.fillText('読み込み段階の目安', 48, 252)
      if (stage === 'error' && failure) {
        ctx.font = 'bold 20px sans-serif'
        ctx.fillStyle = '#ffd0c2'
        ctx.fillText(`失敗箇所: ${failure.source} (${failure.stage})`, 48, 294, 920)
        ctx.font = '18px sans-serif'
        wrapCanvasText(ctx, failure.message, 920, 4).forEach((line, index) => {
          ctx.fillText(line, 48, 326 + index * 22, 920)
        })
      }
      texture.needsUpdate = true
      lastTextureUpdateAt.current = now
      lastDrawnPercent.current = percent
      lastDrawnStage.current = stage
      lastDrawnFailure.current = failure
    }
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
        <planeGeometry args={[1.8, 1.8 * panelHeight / 1024]} />
        <meshBasicMaterial map={texture} depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={progressFill} position={[0, (panelHeight / 2 - 184) * 1.8 / 1024, 0.001]}
        renderOrder={100001} frustumCulled={false}>
        <planeGeometry args={[790 * 1.8 / 1024, 20 * 1.8 / 1024]} />
        <meshBasicMaterial color="#a7d6a2" depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

type StreamingLoadingState = {
  status?: string
  progress?: number
  phase?: string
  startedAt?: number
  completedAt?: number
  error?: string
}

// 追加区間の準備状況だけを小さく表示し、初期ローダーとは独立させる。
function StreamingLoadingDisplay() {
  const panel = useRef<Group>(null)
  const fill = useRef<Mesh>(null)
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 112
    const result = new CanvasTexture(canvas)
    result.colorSpace = SRGBColorSpace
    return result
  }, [])
  const lastDrawAt = useRef(0)
  const lastKey = useRef('')
  const scratch = useMemo(() => ({ position: new Vector3(), rotation: new Quaternion(), offset: new Vector3() }), [])
  useEffect(() => () => texture.dispose(), [texture])

  useFrame(({ camera, scene }) => {
    const now = performance.now()
    const metrics = (scene.userData.xriftStreamingLoading ?? scene.userData.xriftWorldLoading) as StreamingLoadingState | undefined
    const status = metrics?.status ?? ''
    const error = metrics?.error ?? ''
    const completedAt = metrics?.completedAt
    const pending = ['preparing', 'geometry-prepared', 'mounting', 'loading-assets'].includes(status)
    const failed = status === 'error' || !!error
    const readyVisible = status === 'ready' && typeof completedAt === 'number'
      && Number.isFinite(completedAt) && now - completedAt < 1200
    const isVisible = pending || failed || readyVisible
    const rawProgress = Number(metrics?.progress)
    const initialPreparingProgress = status === 'preparing' && !scene.userData.xriftStreamingLoading
      ? Math.min(10, 1 + Math.max(0, now - (metrics?.startedAt ?? now)) / 1300) : 0
    const progress = failed ? 0 : readyVisible ? 100 : Number.isFinite(rawProgress)
      ? Math.max(0, Math.min(99, Math.round(Math.max(rawProgress, initialPreparingProgress))))
      : status === 'preparing' ? 8 : status === 'geometry-prepared' ? 55
        : status === 'mounting' ? 72 : status === 'loading-assets' ? 88 : 0
    const phase = metrics?.phase ?? (status === 'geometry-prepared' ? '地形・道路の準備完了' : '')
    if (isVisible) {
      const key = `${failed ? 'error' : status}|${progress}|${phase}|${error}`
      if (key !== lastKey.current && (lastDrawAt.current === 0 || now - lastDrawAt.current >= 250 || failed)) {
        const canvas = texture.image as HTMLCanvasElement
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          ctx.fillStyle = failed ? '#402522' : '#172b29'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.fillStyle = failed ? '#ffd0c2' : '#dceae0'
          ctx.font = 'bold 30px sans-serif'
          const title = failed ? 'ワールド読み込みエラー' : `ローディング ${progress}%`
          ctx.fillText(title, 18, 40, 476)
          ctx.fillStyle = failed ? '#f0b6a8' : '#a9bdb4'
          ctx.font = '18px sans-serif'
          const detail = failed ? error : phase
          if (detail) ctx.fillText(detail, 18, 76, 476)
          ctx.fillStyle = '#415854'
          ctx.fillRect(18, 88, 476, 8)
          texture.needsUpdate = true
          lastKey.current = key
          lastDrawAt.current = now
        }
      }
    }

    if (!panel.current) return
    panel.current.visible = isVisible
    if (!isVisible) return
    camera.getWorldPosition(scratch.position)
    camera.getWorldQuaternion(scratch.rotation)
    const viewWidth = 4 / camera.projectionMatrix.elements[0]
    const viewHeight = 4 / camera.projectionMatrix.elements[5]
    scratch.offset.set(-viewWidth * 0.34, viewHeight * 0.40, -2).applyQuaternion(scratch.rotation)
    panel.current.position.copy(scratch.position).add(scratch.offset)
    panel.current.quaternion.copy(scratch.rotation)
    const width = Math.min(1.35, viewWidth * 0.34)
    panel.current.scale.setScalar(width / 1.35)
    if (fill.current) {
      const unit = 1.35 / 512
      fill.current.scale.x = progress / 100
      fill.current.position.set((18 + 238 * progress / 100 - 256) * unit, (56 - 92) * unit, 0.001)
    }
  })

  return (
    <group ref={panel} visible={false}>
      <mesh renderOrder={100000} frustumCulled={false}>
        <planeGeometry args={[1.35, 1.35 * 112 / 512]} />
        <meshBasicMaterial map={texture} depthTest={false} depthWrite={false} toneMapped={false} transparent />
      </mesh>
      <mesh ref={fill} position={[-0.627, -0.095, 0.001]} renderOrder={100001} frustumCulled={false}>
        <planeGeometry args={[476 * 1.35 / 512, 8 * 1.35 / 512]} />
        <meshBasicMaterial color="#a7d6a2" depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

class WorldLoadBoundary extends Component<{ children: ReactNode; onError: (source: string, error?: unknown) => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('XRiftワールドの読み込みに失敗しました', error, info.componentStack)
    this.props.onError('ワールド描画', error)
  }
  render() { return this.state.failed ? null : this.props.children }
}

function MountedWorld({ world: Scene, onReady, ...props }: WorldProps & {
  world: React.ComponentType<LoadedWorldProps>; onReady: () => void
}) {
  return <Scene {...props} onPrepared={onReady} />
}

export function World(props: WorldProps) {
  const r3fScene = useThree(state => state.scene)
  const [stage, setStage] = useState<Stage>('starting')
  const [failure, setFailure] = useState<LoaderFailure | null>(null)
  const [scene, setScene] = useState<React.ComponentType<LoadedWorldProps> | null>(null)
  const worldRoot = useRef<Group>(null)
  const [dismissed, setDismissed] = useState(false)
  const stageRef = useRef(stage)
  stageRef.current = stage
  const pendingScene = useRef<React.ComponentType<LoadedWorldProps> | null>(null)
  const frames = useRef(0)
  const readyTime = useRef(0)
  const alive = useRef(true)
  const loaderTimeline = useRef<{
    currentStage: Stage | null; startedAt: number; stageStartedAt: number
    phases: Array<{ stage: Stage; durationMs: number }>
  }>({ currentStage: null, startedAt: 0, stageStartedAt: 0, phases: [] })
  useEffect(() => {
    const now = performance.now()
    const timeline = loaderTimeline.current
    if (timeline.currentStage === null) {
      timeline.startedAt = now
      timeline.stageStartedAt = now
      timeline.currentStage = stage
    } else if (timeline.currentStage !== stage) {
      timeline.phases.push({ stage: timeline.currentStage, durationMs: now - timeline.stageStartedAt })
      timeline.stageStartedAt = now
      timeline.currentStage = stage
    }
    r3fScene.userData.xriftLoaderTiming = {
      phases: [...timeline.phases], currentStage: timeline.currentStage,
      currentStageDurationMs: now - timeline.stageStartedAt, totalElapsedMs: now - timeline.startedAt,
    }
    r3fScene.userData.xriftWorldLoaderReady = stage === 'ready'
    return () => { r3fScene.userData.xriftWorldLoaderReady = false }
  }, [r3fScene, stage])
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  const ready = useCallback(() => {
    readyTime.current = 0
    setStage('prewarming')
  }, [])
  const fail = useCallback((source: string, reason?: unknown) => {
    const message = reason instanceof Error
      ? `${reason.name}: ${reason.message}` : reason === undefined ? '詳細を取得できませんでした' : String(reason)
    const details: LoaderFailure = { stage: stageRef.current, source, message, occurredAt: Date.now() }
    r3fScene.userData.xriftWorldLoaderFailure = details
    console.error('XRiftワールドの読み込みに失敗しました', details)
    // ルートのウォームアップ失敗時も、すでに読み込んだワールドを表示して黒画面を避ける。
    if (worldRoot.current) worldRoot.current.visible = true
    setFailure(details)
    setStage('error')
  }, [r3fScene])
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
    }).catch(error => {
      if (!active || !alive.current) return
      console.error('ワールドモジュールの読み込みに失敗しました', error)
      fail('ワールドモジュール読み込み', error)
    })
    return () => { active = false }
  }, [stage, fail])
  return (
    <>
      {scene && <group ref={worldRoot}>
        <WorldLoadBoundary onError={fail}><MountedWorld world={scene} onReady={ready} {...props} /></WorldLoadBoundary>
      </group>}
      {!dismissed && <LoadingDisplay stage={stage} failure={failure} />}
      <StreamingLoadingDisplay />
      {scene && stage === 'prewarming' && <RouteWarmup root={worldRoot} position={props.position} scale={props.scale}
        initialFocusDistanceMeters={props.initialLoadingFocusDistanceMeters}
        onComplete={() => setStage('ready')} />}
    </>
  )
}
