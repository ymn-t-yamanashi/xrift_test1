import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import { useSpawnPoint, useTeleport, useUsers } from '@xrift/world-components'
import { getRoadRenderPointAtDistance } from '../src/roadGeometry'
import { COURSE_END_DISTANCE_METERS, SPAWN_DISTANCE_METERS } from '../src/route'

const stations = [SPAWN_DISTANCE_METERS, 3400, 4560, 5719.113, 6641, COURSE_END_DISTANCE_METERS]
const key = (down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {
  code: 'KeyW', key: 'w', bubbles: true,
}))
const readHudSpeed = () => {
  const speed = Number.parseFloat(document.querySelector('[data-movement-speed]')?.textContent ?? '')
  return Number.isFinite(speed) ? speed : null
}

type Check = {
  station: number
  settled: boolean
  groundError: number | null
  forwardMeters: number
  walkedMeters: number
  stopDrift: number
  stableWhileStopped: boolean
  sdkGroundedWhileStopped: boolean
  stopGroundError: number | null
  stopVerticalSpeed: number
  jumpHeight?: number
  hudPeakSpeed: number
  hudStoppedSpeed: number | null
  settleDetails: { horizontalError: number; grounded: boolean; verticalSpeed: number; diagnostics?: unknown }
}

// 実際の物理プレイヤーの足元と接地状態を読む。カメラ位置は変更しない。
export function WalkingProbe() {
  const { teleport } = useTeleport()
  const spawnPoint = useSpawnPoint()
  const { getLocalMovement } = useUsers()
  const { world, rapier } = useRapier()
  const state = useRef({
    station: 0, phase: 'warmup' as 'warmup' | 'settle' | 'walk' | 'stop' | 'jump' | 'done',
    frames: 0, stableFrames: 0, start: { x: 0, y: 0, z: 0 }, stop: { x: 0, y: 0, z: 0 },
    jumpStartY: 0,
    hudPeakSpeed: 0,
    stopTime: 0,
    settled: false, groundError: null as number | null, forwardMeters: 0, walkedMeters: 0,
    settleDetails: { horizontalError: 0, grounded: false, verticalSpeed: 0 } as Check['settleDetails'],
    checks: [] as Check[],
  })
  useFrame(() => {
    const s = state.current
    if (s.phase === 'done') return
    const distance = stations[s.station]
    const point = getRoadRenderPointAtDistance(distance)
    const movement = getLocalMovement()
    const pos = movement.position
    const transition = (phase: typeof s.phase) => { s.phase = phase; s.frames = 0 }
    const groundError = () => {
      const hit = world.castRay(new rapier.Ray({ x: pos.x, y: pos.y + 1, z: pos.z }, { x: 0, y: -1, z: 0 }),
        4, true, undefined, undefined, undefined, undefined, (collider) => collider.parent()?.isFixed() ?? false)
      return hit ? Math.abs(1 - hit.timeOfImpact) : null
    }
    s.frames += 1
    if (s.phase === 'warmup') {
      const nearSpawn = spawnPoint && Math.hypot(pos.x - point.x, pos.z - point.z) < 1.25
        && movement.isGrounded && groundError() !== null && Math.abs(movement.verticalSpeed) < 0.3
      s.stableFrames = nearSpawn ? s.stableFrames + 1 : 0
      if (s.frames < 20 || s.stableFrames < 4) {
        if (s.frames < 120) return
      }
      // 実際のスポーン登録と接地を待ってから最初の地点を検証する。
      s.stableFrames = 0
      transition('settle')
      return
    }
    if (s.phase === 'settle') {
      const error = groundError()
      const horizontalError = Math.hypot(pos.x - point.x, pos.z - point.z)
      s.settleDetails = { horizontalError, grounded: movement.isGrounded, verticalSpeed: movement.verticalSpeed }
      // 斜面への着地で生じる小さな横ずれを許容する。
      const near = horizontalError < (s.station === 0 ? 1.25 : 0.75)
      const stable = near && movement.isGrounded && error !== null && error <= 0.3
        && Math.abs(movement.verticalSpeed) < 0.3
      s.stableFrames = stable ? s.stableFrames + 1 : 0
      if (s.frames < 8 || s.stableFrames < 4) {
        // 初回の大規模ワールド生成とスポーン登録を待つ。
        if (s.frames < 180) return
        const dynamicBodies: unknown[] = []
        world.forEachRigidBody((body) => {
          if (body.isDynamic()) dynamicBodies.push({ position: body.translation(), velocity: body.linvel(), sleeping: body.isSleeping(), colliders: body.numColliders() })
        })
        const overlaps: unknown[] = []
        world.intersectionsWithShape({ x: pos.x, y: pos.y + 0.8, z: pos.z }, { x: 0, y: 0, z: 0, w: 1 },
          new rapier.Capsule(0.4, 0.4), (collider) => {
            overlaps.push({ shape: collider.shapeType(), position: collider.translation(), fixed: collider.parent()?.isFixed() })
            return true
          })
        s.settleDetails.diagnostics = { position: { ...pos }, expected: { x: point.x, y: point.y, z: point.z }, dynamicBodies, overlaps }
        s.groundError = error
        s.settled = false
      } else {
        s.groundError = error
        s.settled = true
      }
      s.start = { ...pos }
      s.hudPeakSpeed = 0
      key(true)
      transition('walk')
      return
    }
    if (s.phase === 'walk') {
      const hudSpeed = readHudSpeed()
      if (hudSpeed !== null) s.hudPeakSpeed = Math.max(s.hudPeakSpeed, hudSpeed)
      const moved = Math.hypot(pos.x - s.start.x, pos.z - s.start.z)
      if (moved < 4 && s.frames < 150) return
      if (moved < 4) {
        const hit = world.castRay(new rapier.Ray({ x: pos.x, y: pos.y + 0.5, z: pos.z },
          { x: Math.sin(point.heading), y: 0, z: Math.cos(point.heading) }), 2, true,
        undefined, undefined, undefined, undefined, (collider) => collider.parent()?.isFixed() ?? false)
        s.settleDetails.diagnostics = { previous: s.settleDetails.diagnostics, position: { ...pos }, heading: point.heading,
          obstacle: hit ? { position: hit.collider.translation(), shape: hit.collider.shapeType(),
            halfExtents: hit.collider.shapeType() === 1 ? hit.collider.halfExtents() : null, distance: hit.timeOfImpact } : null }
      }
      key(false)
      s.walkedMeters = moved
      s.forwardMeters = (pos.x - s.start.x) * Math.sin(point.heading) + (pos.z - s.start.z) * Math.cos(point.heading)
      s.stop = { ...pos }
      s.stopTime = performance.now()
      transition('stop')
      return
    }
    if (s.phase === 'stop' && s.frames >= 12 && performance.now() - s.stopTime >= 1000) {
      const stopGroundError = groundError()
      s.checks.push({ station: distance, settled: s.settled, groundError: s.groundError,
        forwardMeters: s.forwardMeters, walkedMeters: s.walkedMeters,
        stopDrift: Math.hypot(pos.x - s.stop.x, pos.z - s.stop.z),
        stableWhileStopped: stopGroundError !== null && stopGroundError <= 0.3 && Math.abs(movement.verticalSpeed) < 0.3,
        sdkGroundedWhileStopped: movement.isGrounded, stopGroundError, stopVerticalSpeed: movement.verticalSpeed,
        hudPeakSpeed: s.hudPeakSpeed,
        hudStoppedSpeed: readHudSpeed(),
        settleDetails: { ...s.settleDetails } })
      if (new URLSearchParams(location.search).get('jump') === '1' && (s.station === 1 || s.station === stations.length - 1)) {
        s.jumpStartY = pos.y
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }))
        transition('jump')
        return
      }
    }
    if (s.phase === 'jump') {
      if (s.frames === 2) window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ', bubbles: true }))
      const last = s.checks[s.checks.length - 1]
      last.jumpHeight = Math.max(last.jumpHeight ?? 0, pos.y - s.jumpStartY)
      if (s.frames < 30) return
    }
    if ((s.phase === 'stop' && s.frames >= 12 && performance.now() - s.stopTime >= 1000) || s.phase === 'jump') {
      s.station += 1
      if (s.station < stations.length) {
        const next = getRoadRenderPointAtDistance(stations[s.station])
        teleport({ position: [next.x, next.y + 0.4, next.z], yaw: (next.heading + Math.PI) * 180 / Math.PI })
        s.stableFrames = 0
        transition('settle')
        return
      }
      transition('done')
      const endpoint = new URLSearchParams(location.search).get('report')
      if (endpoint && /^http:\/\/127\.0\.0\.1:\d+\/report\/[a-f0-9]+$/.test(endpoint)) {
        void fetch(endpoint, { method: 'POST', body: JSON.stringify({ walkingChecks: s.checks }) })
      }
      console.log('徒歩検証', s.checks)
    }
  }, 1) // 物理計測中は描画を省き、ソフトウェアGPUの負荷を抑える。
  return null
}
