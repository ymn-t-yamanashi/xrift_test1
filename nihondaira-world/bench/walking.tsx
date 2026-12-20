import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import { useTeleport, useUsers } from '@xrift/world-components'
import { getRoadRenderPointAtDistance } from '../src/roadGeometry'
import { SPAWN_DISTANCE_METERS } from '../src/route'

const stations = [SPAWN_DISTANCE_METERS, 3400, 4560, 5719.113, 6641]
const key = (down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {
  code: 'KeyW', key: 'w', bubbles: true,
}))

type Check = {
  station: number
  settled: boolean
  groundError: number | null
  forwardMeters: number
  walkedMeters: number
  stopDrift: number
  groundedWhileStopped: boolean
  settleDetails: { horizontalError: number; grounded: boolean; verticalSpeed: number }
}

// 実際の物理プレイヤーの足元と接地状態を読む。カメラ位置は変更しない。
export function WalkingProbe() {
  const { teleport } = useTeleport()
  const { getLocalMovement } = useUsers()
  const { world, rapier } = useRapier()
  const state = useRef({
    station: 0, phase: 'warmup' as 'warmup' | 'settle' | 'walk' | 'stop' | 'done',
    frames: 0, stableFrames: 0, start: { x: 0, y: 0, z: 0 }, stop: { x: 0, y: 0, z: 0 },
    settled: false, groundError: null as number | null, forwardMeters: 0, walkedMeters: 0,
    settleDetails: { horizontalError: 0, grounded: false, verticalSpeed: 0 },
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
      if (s.frames < 20) return
      // 最初の地点はワールド本来の SpawnPoint を検証する。
      transition('settle')
      return
    }
    if (s.phase === 'settle') {
      const error = groundError()
      const horizontalError = Math.hypot(pos.x - point.x, pos.z - point.z)
      s.settleDetails = { horizontalError, grounded: movement.isGrounded, verticalSpeed: movement.verticalSpeed }
      // 斜面への着地で生じる小さな横ずれを許容する。
      const near = horizontalError < 0.75
      const stable = near && movement.isGrounded && error !== null && error <= 0.3
        && Math.abs(movement.verticalSpeed) < 0.3
      s.stableFrames = stable ? s.stableFrames + 1 : 0
      if (s.frames < 8 || s.stableFrames < 4) {
        if (s.frames < 180) return
        s.groundError = error
        s.settled = false
      } else {
        s.groundError = error
        s.settled = true
      }
      s.start = { ...pos }
      key(true)
      transition('walk')
      return
    }
    if (s.phase === 'walk') {
      const moved = Math.hypot(pos.x - s.start.x, pos.z - s.start.z)
      if (moved < 4 && s.frames < 150) return
      key(false)
      s.walkedMeters = moved
      s.forwardMeters = (pos.x - s.start.x) * Math.sin(point.heading) + (pos.z - s.start.z) * Math.cos(point.heading)
      s.stop = { ...pos }
      transition('stop')
      return
    }
    if (s.phase === 'stop' && s.frames >= 12) {
      s.checks.push({ station: distance, settled: s.settled, groundError: s.groundError,
        forwardMeters: s.forwardMeters, walkedMeters: s.walkedMeters,
        stopDrift: Math.hypot(pos.x - s.stop.x, pos.z - s.stop.z), groundedWhileStopped: movement.isGrounded,
        settleDetails: { ...s.settleDetails } })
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
