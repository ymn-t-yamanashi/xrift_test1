import React, { useLayoutEffect, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import { BoxGeometry, Color, Mesh, MeshBasicMaterial, Vector3, Vector4, type BufferGeometry, type Material, type Group, type DirectionalLight } from 'three'
import { LAYERS, XRiftProvider, useTeleport } from '@xrift/world-components'
import { DevEnvironment } from '@xrift/world-components/dev'
import { World } from '../src/WorldLoader'
import { getRoadRenderPointAtDistance, ROAD_RENDER_POINTS } from '../src/roadGeometry'
import { createRouteSegmentIndex, getNearestRouteProjection } from '../src/routeSpatialIndex'
import { getTerrainHeight } from '../src/terrainHeight'
import { getTerrainPlacementHeight } from '../src/terrainPlacement'
import { getRoadSurfaceWidthAtDistance } from '../src/constants'
import { getGuardrailCenter, getGuardrailSampleIndices } from '../src/guardrailGeometry'
import { GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS,
  VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, hasGuardrailCollisionAt, hasVirtualGuardrailAt } from '../src/roadFixtures'
import { isSummitVirtualFenceStation } from '../src/summitVirtualFence'
import { createRoadCrackFaces, createRoadRepairFaces } from '../src/roadRepairs'
import { OBSERVED_PAVEMENT_NUMBER_MARKINGS } from '../src/roadFixtures'
import { getHorizonGroundHeight, HORIZON_HEIGHT_DATUM } from '../src/shizuokaHorizon'
import { FUJI_HEIGHT_DATUM, getFujiProjection } from '../src/fujiLandscape'
import { getIzuProjection } from '../src/izuLandscape'
import { addSceneBeforeRender } from '../src/sceneBeforeRender'
import { COURSE_END_DISTANCE_METERS, COURSE_START_DISTANCE_METERS, SPAWN_DISTANCE_METERS, TUNNEL } from '../src/route'
import { getSunShadowAnchor, SUN_OFFSET } from '../src/sunShadow'
import { createDistancePostPlacements } from '../src/distancePosts'
import { getRoadsidePulloutPoint } from '../src/roadsidePullout'
import { getRoadVergePoint, getRoadVergeWidth } from '../src/roadsidePavedVerge'
import { getRoadsidePulloutWidth, ROADSIDE_PULLOUT } from '../src/roadsidePulloutData'
import { getRoadsideParkingHeight } from '../src/roadsideParking'
import { getMappedBuildingSites, getMappedBuildingBaseHeight, isNearMappedBuilding } from '../src/mappedBuildings'
import { getBuildingEntrance } from '../src/buildingEntrance'
import { getBuildingRoofLayout, getObservedBuildingRoofHeight } from '../src/buildingRoof'
import { SHIZUOKA_BUILDING_ROOFS } from '../src/shizuokaBuildingRoofs'
import { getBuildingRooftopEquipment } from '../src/buildingRooftop'
import { getBenchmarkRouteMotion } from './routeMotion'
import config from '../xrift.json'
import { WalkingProbe } from './walking'
import { createGpuFrameTimer, getWebGlRenderer, isHardwareRenderer } from './gpuFrameTimer'
import { trackGpuMemory } from './gpuMemory'
import { createGlSubmitTrace } from './glSubmitTrace'
import { getSceneTreeStats } from './sceneTreeStats'
import { FRAME_BUDGET_MS, FrameSamples, type FrameCounters } from './frameSamples'
import { getMobileGraphicsEstimate } from '../src/mobileGraphics'

let gpuMemory: ReturnType<typeof trackGpuMemory> | undefined
const shaderErrors: string[] = []
const memoryProbe = new URLSearchParams(location.search).get('memory') === '1'
function GpuMemoryProbe() {
  const gl = useThree(state => state.gl)
  const scene = useThree(state => state.scene)
  useLayoutEffect(() => {
    if (!memoryProbe) return
    const context = gl.getContext()
    if (!(context instanceof WebGL2RenderingContext)) return
    const onContextLost = () => window.dispatchEvent(new ErrorEvent('error', { message: 'WebGLコンテキストが失われました' }))
    gl.domElement.addEventListener('webglcontextlost', onContextLost)
    gpuMemory = trackGpuMemory(context, () => {
      const routeDistanceMeters = scene.userData.xriftBenchmarkRouteDistanceMeters
        ?? (scene.userData.xriftWorldLoading as { centerDistanceMeters?: number } | undefined)?.centerDistanceMeters
      return { routeDistanceMeters: Number.isFinite(routeDistanceMeters) ? routeDistanceMeters : null,
        streamingCenterDistanceMeters: (scene.userData.xriftStreamingLoading as { centerDistanceMeters?: number } | undefined)
          ?.centerDistanceMeters ?? null,
        loaderStage: (scene.userData.xriftLoaderTiming as { currentStage?: string } | undefined)?.currentStage ?? null }
    })
    const previous = gl.debug.onShaderError
    gl.debug.onShaderError = (context, program, vertex, fragment) => {
      shaderErrors.push([context.getProgramInfoLog(program), context.getShaderInfoLog(vertex), context.getShaderInfoLog(fragment)].filter(Boolean).join('\n'))
      previous?.(context, program, vertex, fragment)
    }
    return () => {
      gl.domElement.removeEventListener('webglcontextlost', onContextLost)
      gl.debug.onShaderError = previous; gpuMemory?.dispose(); gpuMemory = undefined
    }
  }, [gl, scene])
  return null
}

const widthTransition = new URLSearchParams(location.search).get('width-transition') === '1'
const vegetation = new URLSearchParams(location.search).get('vegetation') === '1'
const hillsideBench = new URLSearchParams(location.search).get('hillside') === '1'
const orchard = new URLSearchParams(location.search).get('orchard') === '1'
const thicketBench = new URLSearchParams(location.search).get('thicket') === '1'
const tunnelBench = new URLSearchParams(location.search).get('tunnel') === '1'
const tunnelComparisonBench = new URLSearchParams(location.search).get('tunnel-comparison') === '1'
if (tunnelComparisonBench && !tunnelBench) throw new Error('トンネル比較はトンネル計測と組み合わせてください')
const nativeBench = new URLSearchParams(location.search).get('native') === '1'
const quickBench = nativeBench && new URLSearchParams(location.search).get('quick') === '1'
const enduranceBench = nativeBench && new URLSearchParams(location.search).get('endurance') === '1'
const throughputBench = nativeBench && new URLSearchParams(location.search).get('throughput') === '1'
const motionBench = nativeBench ? new URLSearchParams(location.search).get('motion') : null
const motionSpeedValue = new URLSearchParams(location.search).get('motion-speed')
const motionSpeed = motionSpeedValue === null ? motionBench === 'fly' ? 20 : 3 : Number(motionSpeedValue)
if (!Number.isFinite(motionSpeed) || motionSpeed <= 0 || motionSpeed > 1000)
  throw new Error('motion-speed は0より大きく1000以下のm/sを指定してください')
const traceBench = new URLSearchParams(location.search).get('frame-trace') === '1'
const disableShaderErrorCheck = new URLSearchParams(location.search).get('disable-shader-error-check') === '1'
if (disableShaderErrorCheck && !traceBench) throw new Error('シェーダー検証の切替にはフレーム診断が必要です')
const precompileScene = new URLSearchParams(location.search).get('precompile-scene') === '1'
if (precompileScene && !traceBench) throw new Error('シーンの事前コンパイルにはフレーム診断が必要です')
const prewarmRoute = new URLSearchParams(location.search).get('prewarm-route') === '1'
const shaderPrecompileState = { ready: !precompileScene, durationMs: null as number | null,
  programCount: null as number | null, parallelCompile: false, error: null as string | null }
const routePrewarmState = { ready: !prewarmRoute, distances: [] as number[], eyeHeights: [] as number[], renderMs: [] as number[],
  startedAt: null as number | null, durationMs: null as number | null }
const getRoutePrewarmDistances = (step: number) => {
  const distances: number[] = []
  for (let distance = COURSE_START_DISTANCE_METERS; distance < COURSE_END_DISTANCE_METERS; distance += step)
    distances.push(distance)
  distances.push(COURSE_END_DISTANCE_METERS)
  return distances
}
const routePrewarmSamples = prewarmRoute ? [
  ...getRoutePrewarmDistances(50).map(distance => ({ distance, eyeHeight: 1.65 })),
  ...getRoutePrewarmDistances(100).map(distance => ({ distance, eyeHeight: 13.65 })),
  ...[1.65, 13.65].map(eyeHeight => ({ distance: SPAWN_DISTANCE_METERS, eyeHeight })),
] : []
const selectedForestCellSize = new URLSearchParams(location.search).get('forest-cell-size')
const forestCellSize: 64 | 96 = selectedForestCellSize === '64' ? 64 : 96
if (selectedForestCellSize && selectedForestCellSize !== '64' && selectedForestCellSize !== '96')
  throw new Error('forest-cell-size は64または96を指定してください')
const selectedTerrainBatchSize = new URLSearchParams(location.search).get('terrain-batch-size')
const terrainBatchSize: 384 | 480 = selectedTerrainBatchSize === '480' ? 480 : 384
if (selectedTerrainBatchSize && !['384', '480'].includes(selectedTerrainBatchSize))
  throw new Error('terrain-batch-size は384または480を指定してください')
const selectedIzuChunkSize = new URLSearchParams(location.search).get('izu-chunk-size')
const izuChunkSize: 20 | 40 | 80 = selectedIzuChunkSize === '20' ? 20 : selectedIzuChunkSize === '80' ? 80 : 40
if (selectedIzuChunkSize && !['20', '40', '80'].includes(selectedIzuChunkSize))
  throw new Error('izu-chunk-size は20、40、80のいずれかを指定してください')
const stationOverrideValue = new URLSearchParams(location.search).get('station')
const selectedStation = stationOverrideValue === null ? undefined : Number(stationOverrideValue)
if (selectedStation !== undefined && (!Number.isFinite(selectedStation) || selectedStation < 0 || selectedStation > COURSE_END_DISTANCE_METERS))
  throw new Error('ベンチ駅程が道路の範囲外です')
const stationRepetitionsValue = new URLSearchParams(location.search).get('station-repetitions')
const stationRepetitions = stationRepetitionsValue === null ? undefined : Number(stationRepetitionsValue)
if (stationRepetitionsValue !== null && (!Number.isInteger(stationRepetitions) || stationRepetitions! < 1 || stationRepetitions! > 12 || selectedStation === undefined))
  throw new Error('station-repetitions は駅程指定とともに1〜12を指定してください')
const routeWindowValue = new URLSearchParams(location.search).get('route-window')
const routeWindow = routeWindowValue === null ? undefined : routeWindowValue.split(':').map(Number)
if (routeWindowValue !== null && (!routeWindow || routeWindow.length !== 2 || !routeWindow.every(Number.isFinite)
  || routeWindow[0] < 0 || routeWindow[1] > COURSE_END_DISTANCE_METERS || routeWindow[0] >= routeWindow[1]
  || selectedStation === undefined || stationRepetitions === undefined))
  throw new Error('route-window は駅程反復指定とともに有効な開始・終了駅程を指定してください')
const singleStation = new URLSearchParams(location.search).get('single-station') === '1'
const traceFirst = new URLSearchParams(location.search).get('trace-first') === '1'
const sceneTreeBench = new URLSearchParams(location.search).get('scene-tree') === '1'
const guardrailPhysicsBench = new URLSearchParams(location.search).get('guardrail-physics') === '1'

function ProgramQueryProbe() {
  const renderer = useThree(state => state.gl)
  const scene = useThree(state => state.scene)
  const camera = useThree(state => state.camera)
  useLayoutEffect(() => {
    if (!traceBench && !precompileScene) return
    const context = renderer.getContext()
    const parameterNames = new Map<number, string>([
      [context.ACTIVE_ATTRIBUTES, 'ACTIVE_ATTRIBUTES'], [context.ACTIVE_UNIFORMS, 'ACTIVE_UNIFORMS'],
      [context.LINK_STATUS, 'LINK_STATUS'], [context.VALIDATE_STATUS, 'VALIDATE_STATUS'],
      [context.TRANSFORM_FEEDBACK_VARYINGS, 'TRANSFORM_FEEDBACK_VARYINGS'],
      [context.ACTIVE_UNIFORM_BLOCKS, 'ACTIVE_UNIFORM_BLOCKS'],
    ])
    const parallelCompile = context.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR?: number } | null
    if (parallelCompile?.COMPLETION_STATUS_KHR !== undefined)
      parameterNames.set(parallelCompile.COMPLETION_STATUS_KHR, 'COMPLETION_STATUS_KHR')
    const methods = ['getProgramParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'getShaderParameter'] as const
    const bindings = context as unknown as Record<string, (...args: unknown[]) => unknown>
    const originals = new Map<string, (...args: unknown[]) => unknown>()
    for (const method of methods) {
      const methodOriginal = bindings[method]
      originals.set(method, methodOriginal)
      const tracked = (...args: unknown[]) => {
        const started = performance.now()
        const result = Reflect.apply(methodOriginal, context, args)
        const duration = performance.now() - started
        if (duration >= 0.2) {
          const detail = method === 'getProgramParameter' && typeof args[1] === 'number'
            ? `-${parameterNames.get(args[1]) ?? `UNKNOWN_${args[1]}`}` : ''
          performance.mark(`xrift-webgl-call-${method}${detail}-${duration.toFixed(2)}ms`)
        }
        return result
      }
      bindings[method] = tracked
    }
    const previousCheck = renderer.debug.checkShaderErrors
    if (disableShaderErrorCheck) renderer.debug.checkShaderErrors = false
    if (precompileScene) {
      shaderPrecompileState.parallelCompile = renderer.extensions.has('KHR_parallel_shader_compile')
      if (typeof renderer.compileAsync !== 'function') {
        shaderPrecompileState.error = 'WebGLRenderer.compileAsync がありません'
        shaderPrecompileState.ready = true
      } else {
        const started = performance.now()
        void renderer.compileAsync(scene, camera).then(() => {
          shaderPrecompileState.durationMs = performance.now() - started
          shaderPrecompileState.programCount = renderer.info.programs?.length ?? null
          performance.mark(`xrift-scene-precompile-${shaderPrecompileState.durationMs.toFixed(0)}ms`)
          shaderPrecompileState.ready = true
        }).catch(error => {
          shaderPrecompileState.error = error instanceof Error ? error.message : String(error)
          shaderPrecompileState.ready = true
        })
      }
    }
    return () => {
      for (const method of methods) {
        if (bindings[method] !== originals.get(method)) bindings[method] = originals.get(method)!
      }
      if (disableShaderErrorCheck) renderer.debug.checkShaderErrors = previousCheck
    }
  }, [renderer, scene, camera])
  return null
}

const selectedDuration = new URLSearchParams(location.search).get('duration-ms')
const nativeDuration = selectedDuration === null ? enduranceBench ? 30000 : quickBench ? 5000 : 30000 : Number(selectedDuration)
if (selectedDuration !== null && (!Number.isInteger(nativeDuration) || nativeDuration < 5000 || nativeDuration > 3_000_000))
  throw new Error('duration-ms は5000〜3000000msで指定してください')
type RouteProfileBin = { startDistanceMeters: number; frames: number; sumMs: number; maxMs: number
  overBudgetFrames: number; histogram: Uint32Array }
const routeProfilePercentile = (bin: RouteProfileBin, fraction: number) => {
  const target = Math.ceil(bin.frames * fraction)
  let accumulated = 0
  for (let index = 0; index < bin.histogram.length; index++) {
    accumulated += bin.histogram[index]
    if (accumulated >= target) return index < 48 ? (index + 1) / 2 : bin.maxMs
  }
  return bin.maxMs
}
const summarizeRouteProfile = (profile: Map<number, RouteProfileBin>) => [...profile.values()]
  .sort((a, b) => a.startDistanceMeters - b.startDistanceMeters)
  .map(bin => ({ startDistanceMeters: bin.startDistanceMeters,
    endDistanceMeters: Math.min(COURSE_END_DISTANCE_METERS, bin.startDistanceMeters + 250),
    frames: bin.frames, frameMeanMs: bin.sumMs / bin.frames,
    frameP95Ms: routeProfilePercentile(bin, 0.95), frameP99Ms: routeProfilePercentile(bin, 0.99),
    frameMaxMs: bin.maxMs, overBudgetFrames: bin.overBudgetFrames,
    overBudgetFraction: bin.overBudgetFrames / bin.frames }))
const baseStations = tunnelBench ? tunnelComparisonBench
  ? [TUNNEL.fromMeters - 62, TUNNEL.fromMeters - 12, TUNNEL.centerMeters, TUNNEL.toMeters + 12, TUNNEL.toMeters + 62]
  : [TUNNEL.fromMeters - 12, TUNNEL.centerMeters, TUNNEL.toMeters + 12]
  : thicketBench ? [1190, 3700, 4215] : hillsideBench ? [3200, 4215, 6200] : orchard ? [2249, 2294, 2300] : vegetation ? [696, 3400, 6641.735]
  : widthTransition ? [5699.113, 5719.113, 5739.113] : [2288, 3400, 4560]
if (selectedStation !== undefined) baseStations.splice(0, baseStations.length, selectedStation)
const stations = traceFirst ? [baseStations[0]]
  : stationRepetitions !== undefined ? Array.from({ length: stationRepetitions }, () => baseStations[0])
  : singleStation ? [baseStations[0]]
  : nativeBench && !quickBench ? [...baseStations, ...baseStations, ...baseStations] : baseStations
const preview = new URLSearchParams(location.search).get('preview-vegetation')
const horizonPreview = new URLSearchParams(location.search).get('preview-horizon') === '1'
const woodlandFlightPreview = new URLSearchParams(location.search).get('preview-woodland-flight') === '1'
const pinePreview = new URLSearchParams(location.search).get('preview-pine') === '1'
const surroundingsPreview = new URLSearchParams(location.search).get('preview-surroundings')
const coastPreview = new URLSearchParams(location.search).get('preview-coast') === '1'
const fujiPreview = new URLSearchParams(location.search).get('preview-fuji') === '1'
const izuPreview = new URLSearchParams(location.search).get('preview-izu') === '1'
const tunnelPreview = new URLSearchParams(location.search).get('preview-tunnel')
const roadsidePreview = new URLSearchParams(location.search).get('preview-roadside') === '1'
const thicketPreview = new URLSearchParams(location.search).get('preview-thicket')
const hillsidePreview = new URLSearchParams(location.search).get('preview-hillside')
const guardrailPreview = new URLSearchParams(location.search).get('preview-guardrail')
const courseEndPreview = new URLSearchParams(location.search).get('preview-course-end') === '1'
const parkingPreview = new URLSearchParams(location.search).get('preview-roadside-parking')
const summitParkingPreview = new URLSearchParams(location.search).get('preview-summit-parking') === '1'
const terrainEndPreview = new URLSearchParams(location.search).get('preview-terrain-end')
const buildingPreview = new URLSearchParams(location.search).get('preview-building') === '1'
const windowPreview = new URLSearchParams(location.search).get('preview-window') === '1'
const entrancePreview = new URLSearchParams(location.search).get('preview-entrance') === '1'
const rooftopPreview = new URLSearchParams(location.search).get('preview-rooftop')
const junctionPreview = new URLSearchParams(location.search).get('preview-junction') === '1'
const intersectionPreview = new URLSearchParams(location.search).get('preview-intersection')
const upperJunctionPreview = new URLSearchParams(location.search).get('preview-upper-junction')
const distancePostPreview = new URLSearchParams(location.search).get('preview-distance-post')
const aerialMarkPreview = new URLSearchParams(location.search).get('preview-aerial-marks')
const pulloutPreview = new URLSearchParams(location.search).get('preview-pullout')
const repairPreview = new URLSearchParams(location.search).get('preview-repair')
const crackPreview = new URLSearchParams(location.search).get('preview-crack')
const numberPreview = new URLSearchParams(location.search).get('preview-number')
const warningPreview = new URLSearchParams(location.search).get('preview-warning')
const speedSignPreview = new URLSearchParams(location.search).get('preview-speed-sign')
const warningBack = new URLSearchParams(location.search).get('back') === '1'
const repairPreviewFaces = repairPreview ? createRoadRepairFaces().filter(face => face.outline.length === 8) : []
const crackPreviewFaces = crackPreview ? createRoadCrackFaces(createRoadRepairFaces()) : []
const plantTargets: Record<number, [number, number]> = { 696: [603.38, -61.09], 6641.735: [2604.71, 513.99], 2249: [875.5, 1421.5], 2294: [883, 1413.4], 2300: [879.4, 1423.7] }
const routeIndex = createRouteSegmentIndex(ROAD_RENDER_POINTS)
const entranceView = entrancePreview ? (() => {
  const ground = (x: number, z: number) => getTerrainPlacementHeight(x, z, ROAD_RENDER_POINTS, routeIndex,
    getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex))
  const road = (x: number, z: number) => getNearestRouteProjection(x, z, ROAD_RENDER_POINTS, routeIndex)
  for (const site of getMappedBuildingSites()) {
    if (site.area < 50) continue
    let highest = -Infinity
    site.outline.forEach(([x, z], i) => {
      const [bx, bz] = site.outline[(i + 1) % site.outline.length]
      const n = Math.max(1, Math.ceil(Math.hypot(bx - x, bz - z) / 4))
      for (let j = 0; j <= n; j++) highest = Math.max(highest, ground(x + (bx - x) * j / n, z + (bz - z) * j / n))
    })
    const base = getMappedBuildingBaseHeight(site, highest, ROAD_RENDER_POINTS, routeIndex)
    const observed = site.source === 'plateau' ? SHIZUOKA_BUILDING_ROOFS[site.id] : undefined
    const layout = observed ? null : getBuildingRoofLayout(site.outline, site.usages, site.heightMeters, site.floors, site.id)
    const eave = observed ? Math.min(...site.outline.map(([x, z]) => getObservedBuildingRoofHeight(observed, base + site.heightMeters, x, z)))
      : base + site.heightMeters - (layout?.rise ?? 0)
    const entrance = getBuildingEntrance(site.outline, base, (eave - base) / site.floors, ground,
      (x, z) => road(x, z).nearestDistance, (x, z) => {
        const p = road(x, z)
        return p.nearestDistance >= getRoadSurfaceWidthAtDistance(p.nearestDistanceMeters) / 2 + 0.5
          && !isNearMappedBuilding(x, z, 0.15, site.id)
      })
    if (!entrance || entrance.steps.length < 5) continue
    const first = entrance.steps[0], last = entrance.steps[entrance.steps.length - 1]
    const center = (step: typeof first) => step.corners.reduce(([x, z], p) => [x + p[0] / 4, z + p[1] / 4], [0, 0])
    const [ax, az] = center(first), [bx, bz] = center(last), length = Math.hypot(bx - ax, bz - az)
    return { position: new Vector3(bx + (bx - ax) / length * 3, last.top + 1.6, bz + (bz - az) / length * 3),
      target: new Vector3(ax, first.top + 0.9, az) }
  }
  return null
})() : null
const rooftopSite = rooftopPreview ? getMappedBuildingSites().filter(site => site.source === 'plateau'
  && getBuildingRooftopEquipment(site.outline, site.usages, site.area, site.heightMeters, site.floors).length)
  [Math.max(0, Number(rooftopPreview) - 1)] : undefined
const rooftopTarget = rooftopSite ? (() => {
  const ground = (x: number, z: number) => getTerrainPlacementHeight(x, z, ROAD_RENDER_POINTS, routeIndex,
    getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex))
  let highest = -Infinity
  rooftopSite.outline.forEach(([x, z], i) => {
    const [bx, bz] = rooftopSite.outline[(i + 1) % rooftopSite.outline.length]
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - x, bz - z) / 4))
    for (let j = 0; j <= steps; j++) highest = Math.max(highest, ground(x + (bx - x) * j / steps, z + (bz - z) * j / steps))
  })
  const corners = getBuildingRooftopEquipment(rooftopSite.outline, rooftopSite.usages, rooftopSite.area,
    rooftopSite.heightMeters, rooftopSite.floors)[0].corners
  return new Vector3((corners[0][0] + corners[2][0]) / 2,
    getMappedBuildingBaseHeight(rooftopSite, highest, ROAD_RENDER_POINTS, routeIndex) + rooftopSite.heightMeters,
    (corners[0][1] + corners[2][1]) / 2)
})() : undefined
const previewPost = distancePostPreview ? createDistancePostPlacements(ROAD_RENDER_POINTS, (x, z) =>
  getTerrainPlacementHeight(x, z, ROAD_RENDER_POINTS, routeIndex, getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex)))
  .find((post) => post.distance === Number(distancePostPreview)) : undefined
const plantTarget = (distance: number, fallback: Vector3) => {
  const target = plantTargets[distance]
  if (!target) return fallback
  const [x, z] = target
  return new Vector3(x, getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height + 1.2, z)
}
const diagnostic = new URLSearchParams(location.search).get('diagnose') === '1'
const shadowProbe = new URLSearchParams(location.search).get('shadow-cache')
const warmupFrames = diagnostic ? 6 : 8
const sampleFrames = diagnostic ? 3 : 24
const views = stations.map((distance) => {
  const point = getRoadRenderPointAtDistance(distance)
  const ahead = getRoadRenderPointAtDistance(distance + 18)
  const side = distance === 3200 ? -1 : 1
  return {
    position: new Vector3(point.x, point.y + 1.65, point.z),
    target: thicketBench
      ? new Vector3(ahead.x - Math.cos(ahead.heading) * 6, ahead.y + 1.2, ahead.z + Math.sin(ahead.heading) * 6)
      : hillsideBench
      ? new Vector3(point.x - Math.cos(point.heading) * 20 * side, point.y + 4, point.z + Math.sin(point.heading) * 20 * side)
      : vegetation || orchard ? plantTarget(distance, new Vector3(ahead.x, ahead.y + 1.4, ahead.z)) : new Vector3(ahead.x, ahead.y + 1.4, ahead.z),
  }
})

function VegetationPreview() {
  const { teleport } = useTeleport()
  const scene = useThree(state => state.scene)
  const movedToCourseEnd = useRef(false)
  useLayoutEffect(() => {
    if (!izuPreview || new URLSearchParams(location.search).get('izu-isolated') !== '1') return
    const background = scene.background
    const visibility = new Map<Mesh, boolean>()
    scene.background = new Color('#d8e4e9')
    const remove = addSceneBeforeRender(scene, () => {
      scene.traverse(object => {
        const mesh = object as Mesh
        if (!mesh.isMesh || mesh.name === 'izu-landscape' || mesh.name === 'izu-landscape-chunk' || mesh.name === 'izu-sea-horizon') return
        if (!visibility.has(mesh)) visibility.set(mesh, mesh.visible)
        mesh.visible = false
      })
    })
    return () => { remove(); scene.background = background; visibility.forEach((visible, mesh) => { mesh.visible = visible }) }
  }, [scene])
  useFrame(({ camera, gl, scene }) => {
    const distance = preview?.startsWith('orchard') ? 2294 : preview === 'bamboo' ? 6641.735 : 696
    const point = getRoadRenderPointAtDistance(distance)
    const position = new Vector3(point.x, point.y + 1.65, point.z)
    const target = plantTarget(distance, position)
    if (pinePreview) {
      const frame = getRoadRenderPointAtDistance(1791)
      const x = 866, z = 923
      const y = getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height
      position.set(frame.x, frame.y + 2.2, frame.z)
      target.set(x, y + 6, z)
    } else if (woodlandFlightPreview) {
      // 北側遠景の配置済み樹木を飛行視点から確認する。
      position.set(1246.245, 31.95, -222.798)
      target.set(1239.245, 32, -232.798)
    } else if (pulloutPreview === 'verge') {
      const station = 6435
      const offset = getRoadSurfaceWidthAtDistance(station) / 2 + getRoadVergeWidth(station) / 2
      const center = getRoadVergePoint(station, offset, ROAD_RENDER_POINTS)
      const y = getRoadsideParkingHeight(center.x, center.z, ROAD_RENDER_POINTS, routeIndex)
      position.set(center.x + 0.1, y + 32, center.z + 0.1)
      target.set(center.x, y, center.z)
    } else if (pulloutPreview) {
      const station = 2279
      const offset = getRoadSurfaceWidthAtDistance(station) / 2 + getRoadsidePulloutWidth(station) / 2
      const center = getRoadsidePulloutPoint(station, offset, ROAD_RENDER_POINTS)
      const y = getRoadsideParkingHeight(center.x, center.z, ROAD_RENDER_POINTS, routeIndex)
      target.set(center.x, y + 0.2, center.z)
      if (pulloutPreview === 'top') position.set(center.x + 0.1, y + 35, center.z + 0.1)
      else {
        const approach = getRoadRenderPointAtDistance(ROADSIDE_PULLOUT.from - 8)
        position.set(approach.x, approach.y + 1.65, approach.z)
      }
    } else if (aerialMarkPreview) {
      const station = aerialMarkPreview === 'curve' ? 3407 : aerialMarkPreview === 'yellow' ? 2708 : Math.max(0, Math.min(6950, Number(aerialMarkPreview) || 4400))
      const frame = getRoadRenderPointAtDistance(station), ahead = getRoadRenderPointAtDistance(station + 18)
      position.set(frame.x, frame.y + 1.65, frame.z)
      target.set(ahead.x, ahead.y + 0.2, ahead.z)
      if (aerialMarkPreview === 'curve') {
        position.set(frame.x + 0.1, frame.y + 42, frame.z + 0.1)
        target.set(frame.x, frame.y, frame.z)
      }
      if (aerialMarkPreview === 'yellow') {
        position.set(frame.x + 0.1, frame.y + 80, frame.z + 0.1)
        target.set(frame.x, frame.y, frame.z)
      }
    } else if (speedSignPreview !== null) {
      const station = Number(speedSignPreview) === 1 ? 4700 : 4400
      const frame = getRoadRenderPointAtDistance(station)
      const near = getRoadRenderPointAtDistance(station + (warningBack ? 7 : -7))
      const offset = -(getRoadSurfaceWidthAtDistance(station) / 2 + 0.95)
      position.set(near.x + Math.cos(frame.heading) * 2, near.y + 1.65, near.z - Math.sin(frame.heading) * 2)
      target.set(frame.x - Math.cos(frame.heading) * offset, frame.y + 2.02, frame.z + Math.sin(frame.heading) * offset)
    } else if (warningPreview !== null) {
      const station = [2800, 4700, 6100][Math.min(2, Math.max(0, Math.floor(Number(warningPreview) || 0)))]
      const frame = getRoadRenderPointAtDistance(station)
      const near = getRoadRenderPointAtDistance(station + (warningBack ? 7 : -7))
      const offset = -(getRoadSurfaceWidthAtDistance(station) / 2 + (station === 2800 ? 0.72 : 0.95))
      position.set(near.x, near.y + 1.65, near.z)
      target.set(frame.x - Math.cos(frame.heading) * offset, frame.y + 2.1, frame.z + Math.sin(frame.heading) * offset)
    } else if (numberPreview !== null) {
      const marking = OBSERVED_PAVEMENT_NUMBER_MARKINGS[Math.min(OBSERVED_PAVEMENT_NUMBER_MARKINGS.length - 1,
        Math.max(0, Math.floor(Number(numberPreview) || 0)))]
      const frame = getRoadRenderPointAtDistance(marking.distanceMeters)
      const near = getRoadRenderPointAtDistance(marking.distanceMeters + marking.side * 4)
      const offset = marking.lateralOffsetMeters * marking.side
      position.set(near.x - Math.cos(near.heading) * offset, near.y + 1.45, near.z + Math.sin(near.heading) * offset)
      target.set(frame.x - Math.cos(frame.heading) * offset, frame.y + 0.03, frame.z + Math.sin(frame.heading) * offset)
    } else if (repairPreview || crackPreview) {
      const faces = crackPreview ? crackPreviewFaces : repairPreviewFaces
      const face = faces[Math.min(faces.length - 1, Math.max(0, Math.floor(Number(crackPreview || repairPreview) || 0)))]
      const station = (face.bounds[1] + face.bounds[3]) / 2
      const u = (face.bounds[0] + face.bounds[2]) / 16
      const offset = (0.5 - u) * getRoadSurfaceWidthAtDistance(station)
      const frame = getRoadRenderPointAtDistance(station)
      const near = getRoadRenderPointAtDistance(station - 4)
      position.set(near.x - Math.cos(near.heading) * offset, near.y + 1.45,
        near.z + Math.sin(near.heading) * offset)
      target.set(frame.x - Math.cos(frame.heading) * offset, frame.y + 0.03,
        frame.z + Math.sin(frame.heading) * offset)
    } else if (previewPost) {
      const frame = getRoadRenderPointAtDistance(Math.max(0, previewPost.station - 8))
      position.set(frame.x, frame.y + 1.65, frame.z)
      target.set(previewPost.x, previewPost.y + 1.18, previewPost.z)
    } else if (upperJunctionPreview) {
      const frame = getRoadRenderPointAtDistance(6530), ahead = getRoadRenderPointAtDistance(6552)
      position.set(frame.x, frame.y + 1.65, frame.z)
      target.set(ahead.x + Math.cos(ahead.heading) * 4, ahead.y + 1, ahead.z - Math.sin(ahead.heading) * 4)
      if (upperJunctionPreview === 'top') position.set(2390, target.y + 65, 550)
    } else if (intersectionPreview) {
      const frame = getRoadRenderPointAtDistance(4310)
      position.set(frame.x, frame.y + 1.65, frame.z)
      const x = 1785, z = 1518
      target.set(x, getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height + 1.0, z)
      if (intersectionPreview === 'top') {
        position.set(x - 25, target.y + 45, z + 30)
      }
    } else if (junctionPreview) {
      const frame = getRoadRenderPointAtDistance(1178)
      position.set(frame.x, frame.y + 1.65, frame.z)
      const x = 832, z = 350
      target.set(x, getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height + 1.0, z)
    } else if (entranceView) {
      position.copy(entranceView.position)
      target.copy(entranceView.target)
    } else if (rooftopTarget) {
      target.copy(rooftopTarget).y += 0.7
      position.copy(rooftopTarget).add(new Vector3(9, 10, 9))
    } else if (windowPreview) {
      // 道路近くの建物外壁を斜めから確認する固定視点。
      position.set(2391.4304, 213.3226, 696.1079)
      target.set(2390.0588, 213.3226, 693.4397)
    } else if (buildingPreview) {
      const frame = getRoadRenderPointAtDistance(6452)
      position.set(frame.x, frame.y + 1.65, frame.z)
      const x = 2343.948, z = 589.915
      target.set(x, getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height + 4, z)
    } else if (terrainEndPreview === 'start' || terrainEndPreview === 'end') {
      const end = terrainEndPreview === 'end'
      const frame = getRoadRenderPointAtDistance(end ? ROAD_RENDER_POINTS.at(-1)!.distanceMeters : 0)
      const dx = Math.sin(frame.heading), dz = Math.cos(frame.heading), side = end ? 1 : -1
      position.set(frame.x - dx * side * 3, frame.y + 1.65, frame.z - dz * side * 3)
      target.set(frame.x + dx * side * 6, frame.y, frame.z + dz * side * 6)
    } else if (summitParkingPreview) {
      const frame = getRoadRenderPointAtDistance(6985)
      position.set(2390.1, frame.y + 90, 840.1)
      target.set(2390, frame.y, 840)
    } else if (parkingPreview === 'access') {
      const frame = getRoadRenderPointAtDistance(6582), entrance = getRoadRenderPointAtDistance(6592)
      position.set(frame.x, frame.y + 2.2, frame.z)
      const x = entrance.x - Math.cos(entrance.heading) * 9, z = entrance.z + Math.sin(entrance.heading) * 9
      target.set(x, getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height + 0.4, z)
    } else if (parkingPreview) {
      const frame = getRoadRenderPointAtDistance(6560)
      position.set(frame.x, frame.y + 2.2, frame.z)
      const x = 2434, z = 551
      target.set(x, getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height + 0.3, z)
    } else if (courseEndPreview) {
      const end = getRoadRenderPointAtDistance(COURSE_END_DISTANCE_METERS)
      if (!movedToCourseEnd.current) {
        teleport({ position: [end.x, end.y + 0.9, end.z], yaw: end.heading * 180 / Math.PI + 180 })
        movedToCourseEnd.current = true
      }
      position.set(end.x, end.y + 1.65, end.z)
      target.set(end.x + Math.sin(end.heading) * 12, end.y + 1.65, end.z + Math.cos(end.heading) * 12)
    } else if (guardrailPreview) {
      const distance = guardrailPreview === 'high' ? 5920 : 6848
      const side = guardrailPreview === 'high' ? -1 : 1
      const frame = getRoadRenderPointAtDistance(distance), ahead = getRoadRenderPointAtDistance(distance + 15)
      const offset = getRoadSurfaceWidthAtDistance(distance) / 2 - 0.6
      position.set(frame.x - Math.cos(frame.heading) * offset * side, frame.y + 1.65,
        frame.z + Math.sin(frame.heading) * offset * side)
      const farOffset = getRoadSurfaceWidthAtDistance(distance + 15) / 2 + 0.35
      target.set(ahead.x - Math.cos(ahead.heading) * farOffset * side, ahead.y + 0.55,
        ahead.z + Math.sin(ahead.heading) * farOffset * side)
    } else if (hillsidePreview) {
      const requested = Number(hillsidePreview)
      const distance = requested >= 0 && requested < 6985 ? requested
        : hillsidePreview === 'stone' ? 6200 : hillsidePreview === 'low' ? 4215 : 3200
      const side = hillsidePreview === 'wall' ? -1 : 1
      const frame = getRoadRenderPointAtDistance(distance)
      position.set(frame.x, frame.y + 1.65, frame.z)
      const x = frame.x - Math.cos(frame.heading) * 20 * side
      const z = frame.z + Math.sin(frame.heading) * 20 * side
      target.set(x, getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height + 1, z)
    } else if (thicketPreview) {
      const frame = getRoadRenderPointAtDistance(thicketPreview === 'far' ? 3650 : 3690)
      const targetFrame = getRoadRenderPointAtDistance(3705)
      position.set(frame.x, frame.y + 1.65, frame.z)
      target.set(targetFrame.x - Math.cos(targetFrame.heading) * 6, targetFrame.y + 1.2,
        targetFrame.z + Math.sin(targetFrame.heading) * 6)
    } else if (roadsidePreview) {
      const frame = getRoadRenderPointAtDistance(3580)
      position.set(frame.x, frame.y + 1.65, frame.z)
      const x = frame.x - Math.cos(frame.heading) * 20, z = frame.z + Math.sin(frame.heading) * 20
      target.set(x, frame.y + 2, z)
    } else if (tunnelPreview) {
      const distance = tunnelPreview === 'inside' ? TUNNEL.fromMeters + 34
        : tunnelPreview === 'exit' ? TUNNEL.toMeters - 8 : TUNNEL.fromMeters - 18
      const frame = getRoadRenderPointAtDistance(distance)
      const ahead = getRoadRenderPointAtDistance(distance + 15)
      position.set(frame.x, frame.y + 1.65, frame.z)
      target.set(ahead.x, ahead.y + 1.65, ahead.z)
    } else if (izuPreview) {
      const frame = getRoadRenderPointAtDistance(3400)
      position.set(frame.x, frame.y + 250, frame.z)
      // 天城山付近の方角を、実際の距離を使って投影する。
      const projected = getIzuProjection(45700, 1406 - 73.09, 13500, position)
      target.set(...projected)
    } else if (fujiPreview) {
      const frame = getRoadRenderPointAtDistance(3400)
      // 周囲の樹木に隠れる山体の形状も確認できるよう、検証視点を上げる。
      position.set(frame.x, frame.y + 250, frame.z)
      const projection = getFujiProjection(position.x, position.y, position.z)
      target.set(projection.x, projection.y + (3000 - FUJI_HEIGHT_DATUM) * projection.scale, projection.z)
    } else if (coastPreview) {
      position.set(1530, -35, 2710)
      target.set(2150, -73, 2900)
    } else if (surroundingsPreview) {
      const frame = getRoadRenderPointAtDistance(2288)
      position.set(frame.x, frame.y + 220, frame.z)
      if (surroundingsPreview === 'west') target.set(-500, 40, 800)
      else if (surroundingsPreview === 'east') target.set(3000, 100, 1100)
      else target.set(1200, 0, 2600)
    } else if (horizonPreview) {
      const frame = getRoadRenderPointAtDistance(3400)
      position.set(frame.x, frame.y + 180, frame.z)
      target.set(750, 40, -1000)
    } else if (preview === 'orchard-field') {
      const x = 870, z = 1404, y = getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height
      position.set(x, y + 2.1, z)
      target.set(883, 131, 1414)
    } else if (preview === 'tea-parcel') {
      const x = 597.46, z = -68.62, y = getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height
      position.set(x + 6, y + 4, z - 7)
      target.set(x, y + 0.4, z)
    } else if (preview === 'tea-field' || preview === 'bamboo-field') {
      const [x, z] = preview === 'tea-field' ? [579, -109] : [2598, 508]
      const y = getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height
      position.set(x, y + (preview === 'bamboo-field' ? 1.7 : 8), z)
      if (preview === 'bamboo-field') target.set(2611, y + 2.5, 522)
      else target.set(x + 9, y + 0.5, z + 9)
    }
    camera.position.copy(position)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    const sun = scene.getObjectByName('WorldSun') as DirectionalLight | undefined
    if (sun?.isDirectionalLight) {
      const anchor = getSunShadowAnchor(position, new Vector3())
      sun.target.position.copy(anchor)
      sun.position.copy(anchor).add(new Vector3(...SUN_OFFSET))
    }
    gl.render(scene, camera)
  }, 1)
  return null
}

function RenderProbe({ worldRoot }: { worldRoot: { current: Group | null } }) {
  const { world, rapier } = useRapier()
  const { teleport } = useTeleport()
  const frameStart = useRef(0)
  const previousFrameStart = useRef(0)
  const slowFrames = useRef<Array<{ startStation: number; fromRouteDistance: number; toRouteDistance: number; direction: number | null;
    frame: number; renderFrameId: number; interval: number; previousSubmit: number; beforeRender: number;
    gpuTimeMs: number | null; previousUploads: ReturnType<ReturnType<typeof createGlSubmitTrace>['finish']> }>>([])
  type OverBudgetFrame = { frame: number; fromRouteDistance: number; toRouteDistance: number; direction: number | null; interval: number }
  const glTrace = useRef<ReturnType<typeof createGlSubmitTrace> | null>(null)
  const previousUploads = useRef<ReturnType<ReturnType<typeof createGlSubmitTrace>['finish']>>([])
  const sceneTree = useRef<ReturnType<typeof getSceneTreeStats> | null>(null)
  const sunScratch = useRef({ anchor: new Vector3(), offset: new Vector3(...SUN_OFFSET) })
  const routePrewarmCamera = useRef<{ position: Vector3; quaternion: import('three').Quaternion } | null>(null)
  const routePrewarmInitialView = useRef(false)
  useFrame(() => {
    if (traceBench) { previousFrameStart.current = frameStart.current; frameStart.current = performance.now() }
  }, -1000)
  useFrame(({ camera, gl, scene }) => {
    if (!scene.userData.xriftWorldLoaderReady || !prewarmRoute || routePrewarmState.ready) return
    scene.userData.xriftRouteWarmupSkipShadowUpdate = false
    if (gl.xr.isPresenting) {
      if (routePrewarmCamera.current) {
        camera.position.copy(routePrewarmCamera.current.position)
        camera.quaternion.copy(routePrewarmCamera.current.quaternion)
        camera.updateMatrixWorld()
      }
      if (worldRoot.current) worldRoot.current.visible = true
      routePrewarmState.ready = true
      return
    }
    if (!routePrewarmCamera.current) routePrewarmCamera.current = {
      position: camera.position.clone(), quaternion: camera.quaternion.clone(),
    }
    const sample = routePrewarmSamples[routePrewarmState.distances.length]
    if (!sample) {
      camera.position.copy(routePrewarmCamera.current.position)
      camera.quaternion.copy(routePrewarmCamera.current.quaternion)
      camera.updateMatrixWorld()
      routePrewarmInitialView.current = true
      if (worldRoot.current) worldRoot.current.visible = true
      return
    }
    const point = getRoadRenderPointAtDistance(sample.distance)
    const ahead = getRoadRenderPointAtDistance(Math.min(COURSE_END_DISTANCE_METERS, sample.distance + 18))
    camera.position.set(point.x, point.y + sample.eyeHeight, point.z)
    camera.lookAt(ahead.x, ahead.y + sample.eyeHeight - 0.25, ahead.z)
    camera.updateMatrixWorld()
    if (worldRoot.current) worldRoot.current.visible = true
  }, -101)
  const state = useRef({ station: 0, frame: 0, lastTime: 0, lastRenderStart: 0, lastRenderEnd: 0,
    lastBeforeRender: 0,
    previous: null as FrameCounters | null, gpuFrameResults: new Map<number, number>(),
    previousRouteDistance: stations[0],
    stationStart: 0, sampleStart: 0, renderer: null as string | null, gpuSamples: [] as number[],
    sun: null as DirectionalLight | null,
    shadowUpdates: 0, shadowHook: null as null | (() => void),
    gpuTimer: null as ReturnType<typeof createGpuFrameTimer> | null,
    samples: new FrameSamples(),
    collisions: [] as Array<{ distance: number; roadError: number | null; terrainError: number | null }>,
    shadows: [] as Array<{ distance: number; anchorError: number; directionAgreement: number; enabled: boolean; mapReady: boolean }>,
    horizonChecks: [] as Array<{ x: number; z: number; error: number | null }>,
    roadsideChecks: [] as Array<{ distance: number; offset: number; error: number | null }>,
    guardrailChecks: [] as Array<{ distance: number; side: number; hitDistance: number | null }>,
    shadowSamples: [] as Array<{ station: number; draws: number; triangles: number }>,
    shadowValidation: null as null | { staticDifference: number; movingDifference: number },
    breakdowns: [] as Array<{ distance: number; meshes: unknown; draws: unknown }>,
    overBudgetCount: 0, routeWindowFrames: 0, routeWindowOverBudgetCount: 0,
    routeProfile: new Map<number, RouteProfileBin>(),
    overBudgetFrames: [] as OverBudgetFrame[],
    results: [] as Array<{ distance: number; overBudgetCount: number; routeWindow?: { frames: number; overBudgetCount: number };
      overBudgetFrames?: OverBudgetFrame[]; metrics: ReturnType<FrameSamples['summarize']> & {
        gpuQueryPending: number; gpuQuerySkipped: number; gpuQueryDisjoint: number } }>, done: false })
  const cameraMotion = useRef({ distance: stations[0], direction: null as number | null })
  const motionCameraPosition = useMemo(() => new Vector3(), [])
  const motionCameraTarget = useMemo(() => new Vector3(), [])
  const actualCameraRoutePosition = useMemo(() => new Vector3(), [])
  // 移動カメラはワールドのフレーム処理より先に更新し、同じ視点で可視判定する。
  useFrame(({ camera, scene }) => {
    const current = state.current
    if (!scene.userData.xriftWorldLoaderReady || current.done || (prewarmRoute && !routePrewarmState.ready)) return
    const view = views[current.station]
    if (current.frame === 0) {
      current.stationStart = performance.now()
      if (motionBench !== 'walk' && motionBench !== 'fly')
        teleport({ position: [view.position.x, view.position.y - 1.62, view.position.z] })
    }
    if (motionBench === 'walk' || motionBench === 'fly') {
      const elapsed = Math.max(0, performance.now() - current.stationStart - 2000) / 1000
      const end = 6985.531, movement = getBenchmarkRouteMotion(stations[current.station], elapsed,
        motionSpeed, end)
      const height = motionBench === 'fly' ? 12 : 0
      const point = getRoadRenderPointAtDistance(movement.distanceMeters)
      const ahead = getRoadRenderPointAtDistance(Math.max(0, Math.min(end, movement.distanceMeters + movement.direction * 18)))
      motionCameraPosition.set(point.x, point.y + 1.65 + height, point.z)
      motionCameraTarget.set(ahead.x, ahead.y + 1.4 + height, ahead.z)
      const routeRoot = scene.userData.xriftWorldRoot as Group | undefined
      routeRoot?.updateWorldMatrix(true, false)
      if (routeRoot) {
        motionCameraPosition.applyMatrix4(routeRoot.matrixWorld)
        motionCameraTarget.applyMatrix4(routeRoot.matrixWorld)
      }
      camera.parent?.updateWorldMatrix(true, false)
      if (camera.parent) camera.parent.worldToLocal(motionCameraPosition)
      camera.position.copy(motionCameraPosition)
      camera.lookAt(motionCameraTarget)
      cameraMotion.current.distance = movement.distanceMeters
      cameraMotion.current.direction = movement.direction
      scene.userData.xriftBenchmarkMotionProgress = { distanceMeters: movement.distanceMeters,
        elapsedSeconds: elapsed, direction: movement.direction }
    } else {
      motionCameraPosition.copy(view.position)
      motionCameraTarget.copy(view.target)
      camera.parent?.updateWorldMatrix(true, false)
      if (camera.parent) camera.parent.worldToLocal(motionCameraPosition)
      camera.position.copy(motionCameraPosition)
      camera.lookAt(motionCameraTarget)
      cameraMotion.current.distance = stations[current.station]
      cameraMotion.current.direction = null
    }
    scene.userData.xriftBenchmarkRouteDistanceMeters = cameraMotion.current.distance
    camera.updateMatrixWorld()
    camera.getWorldPosition(actualCameraRoutePosition)
    const routeRoot = scene.userData.xriftWorldRoot as Group | undefined
    if (routeRoot) {
      routeRoot.updateWorldMatrix(true, false)
      routeRoot.worldToLocal(actualCameraRoutePosition)
    } else if (worldRoot.current) {
      worldRoot.current.updateWorldMatrix(true, false)
      worldRoot.current.worldToLocal(actualCameraRoutePosition)
    }
    const actualProjection = getNearestRouteProjection(actualCameraRoutePosition.x, actualCameraRoutePosition.z,
      ROAD_RENDER_POINTS, routeIndex)
    scene.userData.xriftBenchmarkActualCameraProjection = { distanceMeters: actualProjection.nearestDistanceMeters,
      lateralMeters: actualProjection.nearestDistance,
      position: actualCameraRoutePosition.toArray() }
  }, 9)
  useFrame(({ gl, scene, camera, size }) => {
    const current = state.current
    if (!scene.userData.xriftWorldLoaderReady || current.done) return
    if (precompileScene && !shaderPrecompileState.ready) return
    if (prewarmRoute && !routePrewarmState.ready) {
      if (routePrewarmState.startedAt === null) routePrewarmState.startedAt = performance.now()
      const index = routePrewarmState.distances.length
      const finalInitialView = routePrewarmInitialView.current && index >= routePrewarmSamples.length
      if (index >= routePrewarmSamples.length && !finalInitialView) return
      const viewport = gl.getViewport(new Vector4())
      const scissor = gl.getScissor(new Vector4())
      const scissorTest = gl.getScissorTest()
      const renderTarget = gl.getRenderTarget()
      if (index > 0 && !finalInitialView) scene.userData.xriftRouteWarmupSkipShadowUpdate = true
      if (worldRoot.current) worldRoot.current.visible = true
      const renderStart = performance.now()
      try {
        gl.setRenderTarget(null)
        gl.setScissor(0, 0, 1, 1)
        gl.setScissorTest(true)
        gl.render(scene, camera)
      } finally {
        gl.setRenderTarget(renderTarget)
        gl.setViewport(viewport)
        gl.setScissor(scissor)
        gl.setScissorTest(scissorTest)
        scene.userData.xriftRouteWarmupSkipShadowUpdate = false
      }
      routePrewarmState.renderMs.push(performance.now() - renderStart)
      if (finalInitialView) {
        routePrewarmState.durationMs = performance.now() - routePrewarmState.startedAt
        routePrewarmState.ready = true
        performance.mark('xrift-route-prewarm-complete')
      } else {
        const sample = routePrewarmSamples[index]
        routePrewarmState.distances.push(sample.distance)
        routePrewarmState.eyeHeights.push(sample.eyeHeight)
        if (worldRoot.current) worldRoot.current.visible = false
      }
      return
    }
    if (sceneTreeBench && !sceneTree.current && current.frame >= warmupFrames) sceneTree.current = getSceneTreeStats(scene)
    if (traceBench && !glTrace.current) glTrace.current = createGlSubmitTrace(gl.getContext())
    if (nativeBench && current.renderer === null) current.renderer = getWebGlRenderer(gl.getContext())
    const hardware = nativeBench && isHardwareRenderer(current.renderer ?? '')
    if (hardware && !current.gpuTimer) current.gpuTimer = createGpuFrameTimer(gl.getContext())
    const view = views[current.station]
    const routeDistance = cameraMotion.current.distance
    const routeDirection = cameraMotion.current.direction
    camera.updateMatrixWorld()
    const sun = current.sun ??= (scene.getObjectByName('WorldSun') as DirectionalLight | undefined) ?? null
    if (sun?.isDirectionalLight) {
      if (nativeBench && !current.shadowHook) {
        const original = sun.shadow.updateMatrices
        sun.shadow.updateMatrices = function (...args) {
          if (current.sampleStart) current.shadowUpdates++
          return original.apply(this, args)
        }
        current.shadowHook = () => { sun.shadow.updateMatrices = original }
      }
      if (sun.castShadow) {
        const anchor = getSunShadowAnchor(camera.position, sunScratch.current.anchor)
        sun.target.position.copy(anchor)
        sun.position.copy(anchor).add(sunScratch.current.offset)
      }
    }
    if (current.frame === warmupFrames) {
      if (current.station === 0) {
        if (guardrailPhysicsBench) {
          for (const side of [-1, 1]) {
            const samples = getGuardrailSampleIndices(ROAD_RENDER_POINTS, side, GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, hasGuardrailCollisionAt)
            for (const target of [500, 2500, 4500]) {
              for (let i = 0; i < samples.length - 1; i++) {
                const a = samples[i], b = samples[i + 1]
                const distance = (ROAD_RENDER_POINTS[a].distanceMeters + ROAD_RENDER_POINTS[b].distanceMeters) / 2
                if (distance < target || !hasGuardrailCollisionAt(distance, side) || isSummitVirtualFenceStation(distance, side)) continue
                const clearance = hasVirtualGuardrailAt(distance, side) ? VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS : GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
                const start = getGuardrailCenter(ROAD_RENDER_POINTS, a, side, clearance), end = getGuardrailCenter(ROAD_RENDER_POINTS, b, side, clearance)
                const x = (start.x + end.x) / 2, y = (start.y + end.y) / 2, z = (start.z + end.z) / 2
                const angle = Math.atan2(end.x - start.x, end.z - start.z), nx = Math.cos(angle), nz = -Math.sin(angle)
                const hit = world.castRay(new rapier.Ray({ x: x + nx * 0.6, y, z: z + nz * 0.6 }, { x: -nx, y: 0, z: -nz }), 1.2, true,
                  undefined, undefined, undefined, undefined, collider => collider.parent()?.isFixed() === true
                    && collider.shapeType() === rapier.ShapeType.Cuboid && Math.abs(collider.halfExtents().x - 0.08) < 0.001)
                current.guardrailChecks.push({ distance, side, hitDistance: hit?.timeOfImpact ?? null })
                break
              }
            }
          }
        }
        const scenery = scene.getObjectByName('non-interactive-scenery')
        if (!scenery) throw new Error('景観の探索区画がありません')
        const interactionMask = (1 << LAYERS.INTERACTABLE) | (1 << LAYERS.GRABBABLE)
        scenery.traverse(object => {
          if (object !== scenery && (object.layers.mask & interactionMask))
            throw new Error('景観区画に操作対象が含まれています')
        })
        current.horizonChecks = [[500, -1230], [1500, -830]].map(([x, z]) => {
          const expected = getHorizonGroundHeight(x, z)! - HORIZON_HEIGHT_DATUM
          const hit = world.castRay(new rapier.Ray({ x, y: 600, z }, { x: 0, y: -1, z: 0 }), 1000, true,
            undefined, undefined, undefined, undefined, (collider) => collider.parent()?.isFixed() ?? false)
          return { x, z, error: hit ? Math.abs(600 - hit.timeOfImpact - expected) : null }
        })
        const loadedRoute = scene.userData.xriftWorldLoading as { startDistanceMeters?: number; endDistanceMeters?: number } | undefined
        for (const distance of [3365, 3580, 5910]) {
          if (loadedRoute && (distance < (loadedRoute.startDistanceMeters ?? -Infinity)
            || distance > (loadedRoute.endDistanceMeters ?? Infinity))) continue
          const p = getRoadRenderPointAtDistance(distance)
          const half = getRoadSurfaceWidthAtDistance(distance) / 2
          for (const offset of [3.2, 4, 6, 9, 15, 25]) {
            const x = p.x - Math.cos(p.heading) * (half + offset)
            const z = p.z + Math.sin(p.heading) * (half + offset)
            const ground = getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex)
            const expected = getTerrainPlacementHeight(x, z, ROAD_RENDER_POINTS, routeIndex, ground)
            const y = p.y + 100
            const hit = world.castRay(new rapier.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 300, true,
              undefined, undefined, undefined, undefined, (collider) => collider.parent()?.isFixed() ?? false)
            current.roadsideChecks.push({ distance, offset, error: hit ? Math.abs(y - hit.timeOfImpact - expected) : null })
          }
        }
      }
      const distance = stations[current.station]
      const point = getRoadRenderPointAtDistance(distance)
      const terrainX = point.x - Math.cos(point.heading) * 9
      const terrainZ = point.z + Math.sin(point.heading) * 9
      const expectedTerrain = getTerrainHeight(terrainX, terrainZ, ROAD_RENDER_POINTS, createRouteSegmentIndex(ROAD_RENDER_POINTS)).height
      const rayHeight = point.y + (distance > TUNNEL.fromMeters && distance < TUNNEL.toMeters ? 3 : 12)
      const terrainRayHeight = Math.max(point.y + 40, expectedTerrain + 5)
      const hitAt = (x: number, z: number, height = rayHeight) => world.castRay(
        new rapier.Ray({ x, y: height, z }, { x: 0, y: -1, z: 0 }), height - point.y + 30, true,
        undefined, undefined, undefined, undefined, (collider) => collider.parent()?.isFixed() ?? false,
      )
      const roadHit = hitAt(point.x, point.z)
      const terrainHit = hitAt(terrainX, terrainZ, terrainRayHeight)
      current.collisions.push({ distance,
        roadError: roadHit ? Math.abs(rayHeight - roadHit.timeOfImpact - point.y - 0.02) : null,
        terrainError: terrainHit ? Math.abs(terrainRayHeight - terrainHit.timeOfImpact - expectedTerrain) : null })
    }
    if (current.frame === warmupFrames) {
      if (!sun?.isDirectionalLight) throw new Error('太陽光がありません')
      const target = sun.target.getWorldPosition(new Vector3())
      const direction = sun.getWorldPosition(new Vector3()).sub(target).normalize()
      current.shadows.push({ distance: stations[current.station], anchorError: target.distanceTo(camera.position),
        directionAgreement: direction.dot(new Vector3(...SUN_OFFSET).normalize()),
        enabled: gl.shadowMap.enabled && sun.castShadow, mapReady: sun.shadow.map !== null })
    }
    const now = performance.now()
    const timedSampling = hardware || enduranceBench
    const sampling = current.frame > warmupFrames && (!timedSampling || now - current.stationStart >= 2000)
    if (sampling && !current.sampleStart) current.sampleStart = now
    if (sampling && current.gpuTimer && (traceBench || current.samples.length % 30 === 0)) {
      for (const sample of current.gpuTimer.pollFrames()) {
        current.gpuSamples.push(sample.milliseconds)
        if (traceBench && sample.frame !== null) {
          current.gpuFrameResults.set(sample.frame, sample.milliseconds)
          for (const slow of slowFrames.current) if (slow.renderFrameId === sample.frame) slow.gpuTimeMs = sample.milliseconds
        }
      }
    }
    if (current.previous && sampling && (!hardware || now > current.sampleStart)) {
      const interval = now - current.lastTime
      const inRouteWindow = routeWindow !== undefined && current.previousRouteDistance >= routeWindow[0]
        && current.previousRouteDistance <= routeWindow[1]
      if (inRouteWindow) current.routeWindowFrames++
      if (interval > FRAME_BUDGET_MS) {
        current.overBudgetCount++
        if (inRouteWindow) current.routeWindowOverBudgetCount++
        if (traceBench) current.overBudgetFrames.push({ frame: current.frame,
          fromRouteDistance: current.previousRouteDistance, toRouteDistance: routeDistance,
          direction: routeDirection, interval })
      }
      if (traceBench && now - current.lastTime > FRAME_BUDGET_MS && slowFrames.current.length < 100) {
        const id = slowFrames.current.length
        const renderFrameId = current.station * 1_000_000 + current.frame - 1
        if (previousFrameStart.current > 0) performance.mark(`xrift-frame-start-${id}`, { startTime: previousFrameStart.current })
        if (current.lastRenderStart > 0) performance.mark(`xrift-render-start-${id}`, { startTime: current.lastRenderStart })
        if (current.lastRenderEnd > 0) performance.mark(`xrift-render-end-${id}`, { startTime: current.lastRenderEnd })
        performance.mark(`xrift-slow-${id}-${(now - current.lastTime).toFixed(1)}ms`)
        slowFrames.current.push({ startStation: stations[current.station], fromRouteDistance: current.previousRouteDistance,
          toRouteDistance: routeDistance, direction: routeDirection, frame: current.frame, interval,
          renderFrameId, previousSubmit: current.previous.submit, beforeRender: current.lastBeforeRender,
          gpuTimeMs: current.gpuFrameResults.get(renderFrameId) ?? null, previousUploads: previousUploads.current })
      }
      current.samples.push(interval, current.previous)
      if (motionBench) {
        const routeBinStart = Math.floor(Math.min(COURSE_END_DISTANCE_METERS,
          Math.max(0, (current.previousRouteDistance + routeDistance) / 2)) / 250) * 250
        let bin = current.routeProfile.get(routeBinStart)
        if (!bin) {
          bin = { startDistanceMeters: routeBinStart, frames: 0, sumMs: 0, maxMs: 0,
            overBudgetFrames: 0, histogram: new Uint32Array(49) }
          current.routeProfile.set(routeBinStart, bin)
        }
        bin.frames++
        bin.sumMs += interval
        bin.maxMs = Math.max(bin.maxMs, interval)
        if (interval > FRAME_BUDGET_MS) bin.overBudgetFrames++
        bin.histogram[Math.min(48, Math.ceil(interval * 2))]++
      }
    }
    const breakdown = diagnostic ? new Map<string, { triangles: number; draws: number }>() : null
    const drawBreakdown = diagnostic ? new Map<string, { triangles: number; draws: number; example: string }>() : null
    const restore: Array<() => void> | null = shadowProbe || diagnostic ? [] : null
    let shadowDraws = 0, shadowTriangles = 0
    if (shadowProbe && current.frame > warmupFrames) {
      if (shadowProbe === 'always' && sun) sun.shadow.autoUpdate = true
      scene.traverseVisible(object => {
        if (!object.castShadow) return
        const original = object.onBeforeShadow
        object.onBeforeShadow = function (...args) {
          original.apply(this, args)
          const [, , , , geometry, , group] = args
          const mesh = object as Mesh & { isInstancedMesh?: boolean; count?: number }
          shadowDraws++
          shadowTriangles += (group?.count ?? geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0)
            / 3 * (mesh.isInstancedMesh ? mesh.count ?? 0 : 1)
        }
        restore!.push(() => { object.onBeforeShadow = original })
      })
    }
    if (diagnostic && current.samples.length === sampleFrames - 1) {
      scene.traverse((object) => {
        const mesh = object as Mesh & { isInstancedMesh?: boolean; count?: number }
        if (!mesh.isMesh) return
        const original = mesh.onBeforeRender
        mesh.onBeforeRender = function (renderer, renderedScene, renderedCamera, geometry: BufferGeometry, material: Material, group: Group) {
          original.call(this, renderer, renderedScene, renderedCamera, geometry, material, group)
          const count = group?.count ?? geometry.index?.count ?? geometry.getAttribute('position')?.count ?? 0
          const instances = mesh.isInstancedMesh ? mesh.count ?? 0 : 1
          const key = `${mesh.name || geometry.type} vertices=${geometry.getAttribute('position')?.count} instances=${instances} ${material.type}`
          const entry = breakdown!.get(key) ?? { triangles: 0, draws: 0 }
          entry.triangles += count / 3 * instances
          entry.draws += 1
          breakdown!.set(key, entry)
          const materialKey = `material ${material.name || material.type} / ${mesh.name || mesh.parent?.name || geometry.type} / ${material.uuid.slice(0, 8)}`
          const materialEntry = drawBreakdown!.get(materialKey) ?? {
            triangles: 0, draws: 0,
            example: `type=${mesh.type} parent=${mesh.parent?.type} count=${instances} vertices=${geometry.getAttribute('position')?.count} world=${mesh.getWorldPosition(new Vector3()).toArray().map(n => n.toFixed(1)).join(',')}`,
          }
          materialEntry.triangles += count / 3 * instances
          materialEntry.draws += 1
          drawBreakdown!.set(materialKey, materialEntry)
        }
        restore!.push(() => { mesh.onBeforeRender = original })
      })
    }
    const start = performance.now()
    if (traceBench) current.lastBeforeRender = start - frameStart.current
    const timeGpu = sampling && !!current.gpuTimer && (traceBench || current.samples.length % 30 === 0)
    if (timeGpu) current.gpuTimer?.begin(current.station * 1_000_000 + current.frame)
    gl.render(scene, camera)
    const renderEnd = performance.now()
    if (glTrace.current) previousUploads.current = glTrace.current.finish()
    if (timeGpu) current.gpuTimer?.end()
    const submit = performance.now() - start
    current.lastRenderStart = start
    current.lastRenderEnd = renderEnd
    if (shadowProbe === 'validate' && current.station === 0 && current.frame === warmupFrames + 1 && sun?.shadow.map) {
      const map = sun.shadow.map
      const read = () => {
        const pixels = new Uint8Array(map.width * map.height * 4)
        gl.readRenderTargetPixels(map, 0, 0, map.width, map.height, pixels)
        return pixels
      }
      const difference = (a: Uint8Array, b: Uint8Array) => a.reduce((n, value, i) => n + Number(value !== b[i]), 0)
      const cached = read()
      sun.shadow.needsUpdate = true
      gl.render(scene, camera)
      const refreshed = read()
      const box = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial())
      box.castShadow = true
      box.position.copy(view.position).add(new Vector3(4, 2, 0))
      scene.add(box)
      gl.render(scene, camera)
      const beforeMove = read()
      box.position.x += 3
      gl.render(scene, camera)
      const afterMove = read()
      scene.remove(box)
      box.geometry.dispose(); box.material.dispose()
      current.shadowValidation = { staticDifference: difference(cached, refreshed), movingDifference: difference(beforeMove, afterMove) }
    }
    if (shadowProbe && current.frame > warmupFrames) current.shadowSamples.push({ station: current.station, draws: shadowDraws, triangles: shadowTriangles })
    if (restore) for (const undo of restore) undo()
    if (breakdown?.size && drawBreakdown) current.breakdowns.push({ distance: stations[current.station],
      meshes: [...breakdown].sort((a, b) => b[1].triangles - a[1].triangles).slice(0, 15),
      draws: [...drawBreakdown].sort((a, b) => b[1].draws - a[1].draws).slice(0, 20) })

    const info = gl.info
    if (!current.previous) current.previous = { submit, calls: 0, triangles: 0, geometries: 0, textures: 0 }
    current.previous.submit = submit
    current.previous.calls = info.render.calls
    current.previous.triangles = info.render.triangles
    current.previous.geometries = info.memory.geometries
    current.previous.textures = info.memory.textures
    current.lastTime = now
    current.previousRouteDistance = routeDistance
    current.frame += 1
    if (timedSampling ? !current.sampleStart || now - current.sampleStart < nativeDuration : current.samples.length < sampleFrames) return

    if (current.gpuTimer) {
      for (const sample of current.gpuTimer.pollFrames()) {
        current.gpuSamples.push(sample.milliseconds)
        if (traceBench && sample.frame !== null) {
          current.gpuFrameResults.set(sample.frame, sample.milliseconds)
          for (const slow of slowFrames.current) if (slow.renderFrameId === sample.frame) slow.gpuTimeMs = sample.milliseconds
        }
      }
    }
    const gpuTimes = current.gpuSamples.sort((a, b) => a - b)
    const gpuQueryStatus = current.gpuTimer?.status() ?? { pending: 0, skipped: 0, disjoint: 0 }
    current.results.push({ distance: stations[current.station], overBudgetCount: current.overBudgetCount,
      ...(routeWindow ? { routeWindow: { frames: current.routeWindowFrames, overBudgetCount: current.routeWindowOverBudgetCount } } : {}),
      ...(traceBench ? { overBudgetFrames: current.overBudgetFrames } : {}), metrics: { ...current.samples.summarize(),
      gpuSamples: gpuTimes.length, gpuP95Ms: gpuTimes.length ? gpuTimes[Math.ceil(gpuTimes.length * 0.95) - 1] : null,
      gpuMaxMs: gpuTimes.length ? gpuTimes[gpuTimes.length - 1] : null, shadowUpdates: current.shadowUpdates,
      gpuQueryPending: gpuQueryStatus.pending, gpuQuerySkipped: gpuQueryStatus.skipped,
      gpuQueryDisjoint: gpuQueryStatus.disjoint } })
    current.shadowUpdates = 0
    current.overBudgetCount = 0
    current.routeWindowFrames = 0
    current.routeWindowOverBudgetCount = 0
    current.gpuTimer?.dispose()
    current.gpuTimer = null
    current.gpuSamples = []
    current.gpuFrameResults.clear()
    current.overBudgetFrames = []
    current.sampleStart = 0
    current.station += 1
    current.frame = 0
    current.lastBeforeRender = 0
    current.lastTime = 0
    current.previous = null
    current.samples = new FrameSamples()
    if (current.station < stations.length) return
    current.done = true
    glTrace.current?.dispose()
    current.shadowHook?.()
    const context = gl.getContext()
    const report = {
      viewport: [size.width, size.height], pixelRatio: gl.getPixelRatio(),
      ...(precompileScene ? { shaderPrecompile: { ...shaderPrecompileState } } : {}),
      ...(prewarmRoute ? { routePrewarm: { ...routePrewarmState } } : {}),
      ...(memoryProbe ? { gpuMemory: gpuMemory?.snapshot(), mobileEstimate: getMobileGraphicsEstimate(), shaderErrors } : {}),
      loading: {
        loader: scene.userData.xriftLoaderTiming ?? null,
        world: scene.userData.xriftWorldLoading ?? null,
        streaming: scene.userData.xriftStreamingLoading ?? null,
        streamingHistory: scene.userData.xriftStreamingHistory ?? [],
        streamingError: scene.userData.xriftStreamingError ?? null,
        streamingCamera: scene.userData.xriftStreamingCamera ?? null,
        streamingGate: scene.userData.xriftStreamingGate ?? null,
        routeWarmup: scene.userData.xriftRouteWarmup ?? null,
      },
      routeMotion: scene.userData.xriftBenchmarkMotionProgress ?? null,
      actualCameraProjection: scene.userData.xriftBenchmarkActualCameraProjection ?? null,
      benchmark: { budgetGraphics: new URLSearchParams(location.search).get('full') !== '1', forestCellSize, terrainBatchSize,
        izuChunkSize, selectedStation, stationRepetitions, routeWindow },
      webgl: context.getParameter(context.VERSION),
      renderer: context.getParameter(context.RENDERER),
      native: nativeBench ? { renderer: current.renderer, hardware, unthrottledRequested: quickBench || throughputBench, motion: motionBench ?? 'fixed',
        motionSpeedMetersPerSecond: motionBench ? motionSpeed : null,
        sampleDurationMs: nativeDuration, repetitions: traceFirst ? 1 : stationRepetitions ?? (singleStation ? 1 : stations.length / baseStations.length) } : null,
      warmupFrames, sampleFrames, results: current.results, collisionChecks: current.collisions,
      ...(traceBench ? { slowFrames: slowFrames.current } : {}),
      ...(sceneTreeBench ? { sceneTree: sceneTree.current } : {}),
      ...(motionBench ? { routeProfile: summarizeRouteProfile(current.routeProfile) } : {}),
      shadowChecks: current.shadows, horizonChecks: current.horizonChecks, roadsideChecks: current.roadsideChecks,
      ...(guardrailPhysicsBench ? { guardrailChecks: current.guardrailChecks } : {}),
      ...(diagnostic ? { breakdowns: current.breakdowns } : {}),
      ...(shadowProbe ? { shadowSamples: current.shadowSamples, shadowValidation: current.shadowValidation } : {}),
    }
    const endpoint = new URLSearchParams(location.search).get('report')
    if (endpoint && /^http:\/\/127\.0\.0\.1:\d+\/report\/[a-f0-9]+$/.test(endpoint)) {
      void fetch(endpoint, { method: 'POST', body: JSON.stringify(report) })
    }
    console.log('Local render benchmark', report)
  }, 1)
  return null
}

function BenchmarkScene() {
  const worldRoot = useRef<Group>(null)
  return <>
    <GpuMemoryProbe />
    <ProgramQueryProbe />
    <group ref={worldRoot}>
      <World quality={new URLSearchParams(location.search).get('full') === '1' ? 'full' : 'auto'}
        benchmarkForestCellSize={forestCellSize} benchmarkTerrainBatchSize={terrainBatchSize} benchmarkIzuChunkSize={izuChunkSize}
        initialLoadingFocusDistanceMeters={selectedStation ?? SPAWN_DISTANCE_METERS} />
    </group>
    {preview || horizonPreview || woodlandFlightPreview || pinePreview || surroundingsPreview || coastPreview || fujiPreview || izuPreview || tunnelPreview || roadsidePreview || thicketPreview || hillsidePreview || guardrailPreview || courseEndPreview || parkingPreview || summitParkingPreview || terrainEndPreview || buildingPreview || windowPreview || entranceView || rooftopTarget || junctionPreview || intersectionPreview || upperJunctionPreview || previewPost || aerialMarkPreview || pulloutPreview || repairPreview || crackPreview || numberPreview !== null || warningPreview !== null || speedSignPreview !== null ? <VegetationPreview /> : new URLSearchParams(location.search).get('walking') === '1' ? <WalkingProbe /> : <RenderProbe worldRoot={worldRoot} />}
  </>
}

createRoot(document.getElementById('root')!).render(
  <XRiftProvider baseUrl="/">
    <DevEnvironment physicsConfig={config.world.physics} camera={config.world.camera}
      outputBufferType={config.world.outputBufferType} worldStorageKey="nihondaira-render-benchmark">
      <BenchmarkScene />
    </DevEnvironment>
  </XRiftProvider>,
)
