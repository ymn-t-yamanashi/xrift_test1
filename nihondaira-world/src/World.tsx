import { useFrame, useThree } from '@react-three/fiber'
import { CuboidCollider, CylinderCollider, RigidBody, TrimeshCollider, useAfterPhysicsStep, useRapier } from '@react-three/rapier'
import { LAYERS, SpawnPoint, useWorldAudio } from '@xrift/world-components'
import { pruneSceneryInteractionRaycasts } from './sceneryRaycast'
import { createDistanceLodHierarchy, disposeDistanceLodHierarchy } from './spatialLodHierarchy'
import { createAmbientAudio } from './ambientAudio'
import { createAmbientHabitat } from './ambientHabitat'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture, DoubleSide, Euler, Float32BufferAttribute, FrontSide, IcosahedronGeometry, LinearFilter, LinearMipMapLinearFilter, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Quaternion, RepeatWrapping, RGBAFormat, SRGBColorSpace, Vector3 } from 'three'
import type { ArrayCamera, Camera, InstancedMesh, Material, PointLight, Scene, Texture, WebGLRenderer } from 'three'
import type { Group } from 'three'
import { BudgetTerrainBatches } from './components/BudgetTerrainBatches'
import { addSceneBeforeRender, isSceneBeforeRenderActive } from './sceneBeforeRender'
import { cacheStaticSubtree } from './staticMeshGroup'
import { Skybox } from './components/Skybox'
import { FujiLandscape } from './components/FujiLandscape'
import { IzuLandscape } from './components/IzuLandscape'
import { SunLight } from './components/SunLight'
import { COLORS, getRoadSurfaceWidthAtDistance, getRoadWidthAtDistance, WORLD_CONFIG } from './constants'
import { getRouteSegmentIndex, getNearestRouteProjection } from './routeSpatialIndex'
import { findNearestRoutePointIndex, getRoutePointWindow, routeWindowContainsDistance, routeWindowContainsRange, routeWindowOverlapsRange } from './routeStreaming'
import { getRouteFrame } from './routeFrame'
import { createTreeTrunkColliders, createTreeTrunkCollidersInSlices, type TreeTrunkInstance } from './treeTrunkCollision'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import { createDigitalTowerGeometry, createDigitalTowerGround, DIGITAL_TOWER_POSITION, getDigitalTowerBaseHeight, isInsideDigitalTowerSite } from './digitalTower'
import { getTerrainSlopeTint, getTerrainTint } from './terrainTint'
import { createRoadGeometry, createRoadGeometryInSlices, ORANGE_CENTER_LINE_WIDTH_METERS } from './roadMesh'
import { getRoadCrossfallHeight } from './roadCrossfall'
import { createDistancePostAtlas, createDistancePostLabelGeometry, createDistancePostPlacements } from './distancePosts'
import { createTunnelLiningPixels, getTunnelLightStations } from './tunnelSurface'
import { createTunnelCoverData, createTunnelWalkwayData } from './tunnelCover'
import { createTunnelLiningGeometry } from './tunnelLining'
import { getShizuokaGroundHeight, getShizuokaRoadsideGroundHeight } from './shizuokaTerrain'
import { getSummitPaintHeight, getSummitRoadGroundHeight } from './summitRoadSurface'
import { getJunctionPedestrianFenceRuns } from './junctionPedestrianFence'
import { getSummitVirtualFencePath, isSummitVirtualFenceStation, prewarmSummitVirtualFencePaths } from './summitVirtualFence'
import { getRoadMeshSampleIndices } from './roadMeshSampling'
import { createRoadEdgeGeometry } from './roadEdgeGeometry'
import { createWhiteCenterLineGeometry } from './whiteCenterLineGeometry'
import { getLandUseTint } from './landUseTint'
import { createTerrainGeometry, createTerrainGeometryInSlices, type TerrainGeometryResult } from './terrainGeometry'
import { createHillsideWallBacking, createHillsideWallParts, HILLSIDE_WALL } from './hillsideWall'
import { createRetainingWallColliders, createRetainingWallGeometry, getRetainingWallFrame, RETAINING_WALLS } from './retainingWallGeometry'
import { createWallMossTexture, fitWallMossPatch } from './wallMossSurface'
import { createStoneBlockGeometry } from './stoneBlockGeometry'
import { createTheatronJunctionOutlineGeometry } from './junctionPaint'
import { createDistanceLimitedInstanceCell, groupSpatialInstances, type SpatialInstance } from './spatialInstances'
import { CANOPY_CELL_SIZE_METERS, CANOPY_DETAIL_CELL_SIZE_METERS, CANOPY_LOD_DISTANCE_METERS, createCanopyLodCell, disposeCanopyLodCell } from './canopyLod'
import { createCanopyFadeMaterials, disposeCanopyFadeMaterials, type CanopyFadeMaterials } from './canopyFade'
import { createFadingCanopyLodCell } from './fadingCanopyLod'
import { createBudgetTreeBatches, createBudgetTreeCell } from './budgetTreeLod'
import { bakeTreeBillboard, createTreeBillboardMaterial, readBillboardMask, mergeColoredTreeGeometry } from './treeBillboard'
import { compactGeometry, createRoadOcclusion, createRoadOcclusionInSlices, isOccludedFromAllViews, usesBudgetGraphics, prepareMobileGraphics, prepareMobileGraphicsInSlices, type RoadOcclusion } from './mobileGraphics'
import { useWorldTerrainUv } from './terrainSurface'
import { getTerrainPlacementGrid } from './terrainPlacement'
import { createDetailedBroadleafCanopyGeometry, createMediumBroadleafCanopyGeometry } from './broadleafDetail'
import { createDetailedConiferCanopyGeometry, createPineCanopyGeometry, createDistantPineCanopyGeometry } from './coniferDetail'
import { createCultivatedPlants, createTeaHedgeGeometry, createTeaSprigGeometry, createBambooGeometry, createTeaLeafTexture, createMappedShrubGeometry, createOrchardTreeGeometry, getTeaHedgeMatrix } from './cultivatedPlants'
import { getForestCommunity, getVegetationKind, isNearNonForestVegetation } from './vegetationMap'
import { getDistantForestTint, getForestCanopyColor } from './vegetationAppearance'
import { getVegetationGroundTint } from './vegetationGroundTint'
import { createForestInfill, createForestInfillInSlices, createDistantWoodlandGeometry, createDistantWoodlandTexture, createNearWoodlandTexture, getDistantBroadleafVariant, DISTANT_BROADLEAF_VARIANT_COUNT, DISTANT_WOODLAND_DRAW_DISTANCE, type ForestInfillTree } from './forestInfill'
import { createRoadsideGrass, createRoadsideGrassGeometry, createRoadsideGrassInSlices } from './roadsideGrass'
import { createMobileRoadsideGrassBatches, createMobileRoadsideGrassCellsInSlices, createMobileRoadsideGrassMaterial, createRoadsideGrassSlopeSampler } from './mobileRoadsideGrass'
import { createHillsideGrassPatches, getHillsideGrassMatrix } from './hillsideGroundCover'
import { createRoadsideParkingAccessGeometry, createRoadsideParkingGeometry, isNearRoadsideParking } from './roadsideParking'
import { createRoadsidePulloutBarrier, createRoadsidePulloutGeometry, isNearRoadsidePullout } from './roadsidePullout'
import { createRoadVergeGeometry, isNearRoadVerge } from './roadsidePavedVerge'
import { createRoadsideParkingMarkings } from './roadsideParkingMarkings'
import { isNearMappedRoadArea } from './mappedRoadArea'
import { createJunctionBarrierSegments, createJunctionGeometry, getIntersectionSurfaceHeight, getIntersectionTriangleSpan, getJunctionSurfaceHeight, getUpperJunctionSurfaceHeight, UPPER_JUNCTION_TRIANGLE_SPAN_METERS, getJunctionVergePoint, isNearJunctionArea } from './plateauJunction'
import { PLATEAU_INTERSECTION_BARRIERS, PLATEAU_INTERSECTION_GAP, PLATEAU_INTERSECTION_RINGS } from './plateauIntersectionData'
import { JUNCTION_GAP } from './plateauJunctionData'
import { UPPER_JUNCTION_BARRIERS, UPPER_JUNCTION_GAP, UPPER_JUNCTION_RINGS } from './plateauUpperJunctionData'
import { createMappedBuildingGeometry, createMappedBuildingGeometryInSlices, isNearMappedBuilding,
  type MappedBuildingBounds } from './mappedBuildings'
import { createBuildingSurfaceTexture } from './buildingSurface'
import { createBuildingFacadeSurfaceTexture } from './buildingFacadeSurface'
import { createBuildingGlassMaterial } from './buildingGlass'
import { createForestContactGeometry, createForestContactTexture, FOREST_CONTACT_CELL_METERS, FOREST_CONTACT_CULL_STEP_METERS, isForestContactCellVisible, isForestContactCellVisibleFromEyes, type ForestContactTree } from './forestContactShadows'
import { createFernGeometry, createForestGrassGeometry, createForestGrassPatches, createForestUnderstory, createUnderstoryLodHierarchy, UNDERSTORY_CELL_METERS } from './forestUnderstory'
import { createWoodlandTrees } from './woodland'
import { createUtilityLayout, createUtilityWireGeometry, isTreeClearOfUtilityLines, UTILITY_POLE_HEIGHT } from './utilityLines'
import { createUtilityPoleGeometry, createUtilityPoleTexture, createUtilityCrossarmGeometry, createUtilityInsulatorGeometry } from './utilityAppearance'
import { MOBILE_TERRAIN_RENDER_CELL_SIZE_METERS, partitionIndexedGeometry, partitionIndexedGeometryInSlices,
  RENDER_CELL_SIZE_METERS, TERRAIN_RENDER_CELL_SIZE_METERS } from './spatialGeometry'
import { createGeometryVisibility } from './geometryVisibility'
import { createWallVineGeometry } from './wallVines'
import { createRoadsideThicket, createThicketGeometry, createThicketInstances, createRoadsideShrubGeometry, createDistantRoadsideShrubGeometry, createDistantThicketGeometry } from './roadsideThicket'
import { createFallenLeafGeometry, createRoadLeafLitter } from './roadLeafLitter'
import { createForestLeafPatchGeometry, createForestLeafPatches, getForestLeafPatchMatrix } from './forestLeafLitter'
import { createShizuokaHorizonGeometryInSlices } from './shizuokaHorizon'
import { createShizuokaSurroundingsInSlices } from './shizuokaSurroundings'
import { createSeaMaterial } from './seaAtmosphere'
import { createDistantForestCanopyInSlices } from './distantForestCanopy'
import { createHorizonWoodland, createHorizonWoodlandGeometry, createSurroundingWoodland, createTerrainWoodland, createTerrainWoodlandInSlices, HORIZON_WOODLAND_DRAW_DISTANCE } from './horizonWoodland'
import { createConiferCanopyGeometry, createTreeWoodGeometry } from './forestGeometry'
import { getTreeGrowthRotation } from './treeGrowthOrientation'
import { getGuardrailPostDistances, getGuardrailTerminalPostDistances, GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, GUARDRAIL_GEOMETRY, GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS, hasGuardrailAt, hasGuardrailCollisionAt, hasVirtualGuardrailAt, OBSERVED_CURVE_FIXTURE, OBSERVED_DRAINAGE_CHANNEL, OBSERVED_GUARDRAIL_GAPS, OBSERVED_JUNCTION_CHANNELIZING_STRIPES, OBSERVED_JUNCTION_LANDSCAPED_ISLAND, OBSERVED_JUNCTION_PEDESTRIAN_FENCE, OBSERVED_JUNCTION_PEDESTRIAN_SIGN, OBSERVED_LOW_RETAINING_WALLS, OBSERVED_PAVEMENT_CHEVRONS, OBSERVED_PAVEMENT_DIAGONAL_STRIPES, OBSERVED_PAVEMENT_DIRECTION_ARROWS, OBSERVED_PAVEMENT_NUMBER_MARKINGS, OBSERVED_PAVEMENT_WARNING_STRIPES, OBSERVED_ROADSIDE_CAUTION_SIGNS, OBSERVED_ROADSIDE_DOUBLE_BEND_WARNING_SIGN, OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS, OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP, OBSERVED_SHARP_CURVE_HATCHING, OBSERVED_SHARP_CURVE_SIGN, OBSERVED_THEATRE_MUSEUM_SIGN, OBSERVED_YELLOW_PAVEMENT_STRIPES, ROADSIDE_PARKING_ENTRANCE } from './roadFixtures'
import { HISTORIC_TOLL_SITES, ROUTE_LENGTH_METERS, SPAWN_DISTANCE_METERS, TUNNEL, type RoadPoint, type RouteWorldPoint } from './route'
import { getRouteNormal, ROAD_RENDER_POINTS } from './roadGeometry'
import { OBSERVED_RAIL_DELINEATORS, OBSERVED_PERFORMING_ARTS_PARK_SIGN } from './roadFixtures'
import { ROADSIDE_PULLOUT } from './roadsidePulloutData'
import { createGuardrailGeometry, createGuardrailLapGeometry, createWeatheredGuardrailLapGeometry, getGuardrailCenter, getGuardrailPostAssembly, getGuardrailSampleIndices, GUARDRAIL_LAP_LENGTH_METERS, GUARDRAIL_LOD_DISTANCE_METERS } from './guardrailGeometry'
import { GUARDRAIL_POST_SPACING_METERS, isWeatheredGuardrailAt } from './roadFixtures'
import { makeTheatreMuseumSignTexture, makePerformingArtsParkSignTexture } from './museumSignTexture'
import { getSignPostBottom } from './signGrounding'
import { getHistoricTollMarkerPlacement, HISTORIC_TOLL_MARKER } from './historicTollMarker'
import { createSummitCrosswalkGeometry } from './summitCrosswalk'
import { drawPavementNumber, drawSpeedLimitSign, SPEED_SIGN_COLORS } from './roadSignAppearance'
import { createRoadRepairGeometryInSlices } from './roadRepairs'
import { createRoadRepairMaterial } from './roadRepairMaterial'
import { createPavementNumberGeometry } from './pavementNumberGeometry'
import { applyPavementNumberWearInSlices } from './pavementNumberWear'
import { createWarningSignPlateGeometry } from './warningSignPlate'
import { drawCurveWarningSign, type CurveWarningKind } from './warningSignAppearance'
import { createSpeedSignMountGeometry, SPEED_SIGN_ASSEMBLY } from './speedSignAssembly'
import { createTreeClearanceRouteIndex, getSummitParkingLayout, isInsideSummitParkingFootprint, shouldKeepForestTree } from './summitFacilities'
import { createSummitParkingSurface } from './summitParkingSurface'
import { createRoadParkingCollision, createRoadParkingCollisionInSlices, splitSummitTerrainCollision, splitSummitTerrainCollisionInSlices, type CollisionMesh, type SummitTerrainCollisionSplit } from './roadParkingCollision'
import { createBarkTexture, createBroadleafSprayTexture, createConiferSprayTexture, createDrainageConcreteTexture, createGalvanizedGuardrailTexture, createGuardrailPostTexture, createNeedleTexture, createRoadNormalTexture, createRoadPaintTexture, createRoadRoughnessTexture, createRoadTexture, createRetainingWallTexture, createStoneWallTexture, createTerrainNormalTexture, createTerrainTexture, createWeatheredGuardrailTexture } from './textures'
import { createThicketSurfaceTexture } from './broadleafSurface'
import { createAerialRoadChevronGeometry } from './aerialRoadMarkings'
import { createAerialCurveMarkingGeometry } from './aerialCurveMarkings'
import { AERIAL_LETTERING_SECTIONS, createAerialRoadLetteringGeometry, createAerialRoadLetteringTexture, type AerialLetteringSection } from './aerialRoadLettering'
import { createAerialMedianGeometry } from './aerialRoadMedian'
import { createSummitApproachMarkings } from './summitApproachMarkings'
import { createAerialCanopyTrees, createOuterCanopyTrees, getCanopyTreeHeightScale, getCanopyTreeScale, isAerialCanopyCovered } from './aerialCanopy'

export interface WorldProps {
  position?: [number, number, number]
  scale?: number
  quality?: 'auto' | 'mobile' | 'full'
  benchmarkForestCellSize?: 64 | 96
  benchmarkTerrainBatchSize?: 384 | 480
  benchmarkIzuChunkSize?: 20 | 40 | 80
  initialLoadingMode?: 'incremental' | 'synchronous'
  initialLoadingSliceMs?: number
  initialLoadingFocusDistanceMeters?: number
}

export type LoadedWorldProps = WorldProps & { onPrepared?: () => void }

type PreparedTerrainScene = {
  terrain: TerrainGeometryResult
  roadOcclusion?: RoadOcclusion
  summitCollision: SummitTerrainCollisionSplit
  points: readonly RoadPoint[]
  centerDistanceMeters: number
  streamedGeometry?: {
    terrainCells: ReturnType<typeof partitionIndexedGeometry>
    distantCells: ReturnType<typeof partitionIndexedGeometry>
    roadGeometry: BufferGeometry
    roadCells: ReturnType<typeof partitionIndexedGeometry>
    roadCollider: CollisionMesh
  }
}

const ROUTE_WINDOW_RADIUS_METERS = ROUTE_LENGTH_METERS
const ROUTE_WINDOW_PREFETCH_METERS = 25
const ROUTE_WINDOW_CENTER_STEP_METERS = 125
const getNextRouteWindowCenter = (distance: number, direction: number) => {
  const center = direction >= 0
    ? Math.ceil(distance / ROUTE_WINDOW_CENTER_STEP_METERS) * ROUTE_WINDOW_CENTER_STEP_METERS
    : Math.floor(distance / ROUTE_WINDOW_CENTER_STEP_METERS) * ROUTE_WINDOW_CENTER_STEP_METERS
  return Math.min(ROUTE_LENGTH_METERS, Math.max(0, center))
}
const ROUTE_MOUNT_FINAL_STAGE = 8

interface SegmentDecoration {
  angle: number
  length: number
  midpoint: RouteWorldPoint
}

const getPaintSurfaceHeight = (points: readonly RoadPoint[], frame: ReturnType<typeof getRouteFrame>, offset: number, height: number) =>
  getSummitPaintHeight(points, frame.point.distanceMeters,
    frame.point.x + frame.normal.x * offset, frame.point.z + frame.normal.z * offset,
    frame.point.y + getRoadCrossfallHeight(offset, frame.point.distanceMeters)) + height

interface BoxInstance {
  position: [number, number, number]
  yaw?: number
  pitch?: number
  scale?: [number, number, number]
  color?: Color
}

const InstancedBoxes = ({
  instances,
  dimensions,
  color,
  roughness = 0.85,
  metalness = 0,
  map,
  createGeometry,
  maxDistance,
}: {
  instances: readonly BoxInstance[]
  dimensions: [number, number, number]
  color: string
  roughness?: number
  metalness?: number
  map?: Texture
  createGeometry?: () => BufferGeometry
  maxDistance?: number
}) => {
  const meshRef = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => createGeometry ? createGeometry() : new BoxGeometry(...dimensions),
    [createGeometry, dimensions[0], dimensions[1], dimensions[2]])
  const material = useMemo(() => new MeshStandardMaterial({ color, map, roughness, metalness }), [color, map, roughness, metalness])
  const matrices = useMemo(() => instances.map((instance) => {
    const position = new Vector3(...instance.position)
    const rotation = new Quaternion().setFromEuler(new Euler(instance.pitch ?? 0, instance.yaw ?? 0, 0, 'YXZ'))
    const scale = new Vector3(...(instance.scale ?? [1, 1, 1]))
    return new Matrix4().compose(position, rotation, scale)
  }), [instances])
  const spatialInstances = useMemo(() => maxDistance === undefined ? []
    : matrices.map((matrix, index) => ({ matrix, color: instances[index].color })), [matrices, instances, maxDistance])

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
    mesh.instanceMatrix.needsUpdate = true
    if (instances.some((instance) => instance.color)) {
      instances.forEach((instance, index) => mesh.setColorAt(index, instance.color ?? new Color('#ffffff')))
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    mesh.computeBoundingSphere()
  }, [instances, matrices])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  if (instances.length === 0) return null
  if (maxDistance !== undefined) return <SpatialInstances instances={spatialInstances} geometry={geometry}
    material={material} maxDistance={maxDistance} />
  return <instancedMesh ref={meshRef} args={[geometry, material, instances.length]} castShadow receiveShadow />
}

const InstancedCylinders = ({
  instances,
  radius,
  height,
  color,
  texture,
  maxDistance,
}: {
  instances: readonly BoxInstance[]
  radius: number
  height: number
  color: string
  texture?: Texture
  maxDistance?: number
}) => {
  const meshRef = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => new CylinderGeometry(radius, radius, height, 10), [radius, height])
  const material = useMemo(() => new MeshStandardMaterial({ color: texture ? '#ffffff' : color,
    map: texture ?? null, roughness: texture ? 0.68 : 0.58, metalness: 0.42 }), [color, texture])
  const matrices = useMemo(() => instances.map((instance) => {
    const position = new Vector3(...instance.position)
    const rotation = new Quaternion().setFromEuler(new Euler(0, instance.yaw ?? 0, 0))
    const scale = new Vector3(...(instance.scale ?? [1, 1, 1]))
    return new Matrix4().compose(position, rotation, scale)
  }), [instances])
  const spatialInstances = useMemo(() => maxDistance === undefined ? []
    : matrices.map((matrix, index) => ({ matrix, color: instances[index].color })), [matrices, instances, maxDistance])

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [matrices])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  if (instances.length === 0) return null
  if (maxDistance !== undefined) return <SpatialInstances instances={spatialInstances} geometry={geometry}
    material={material} maxDistance={maxDistance} cellSize={160} />
  return <instancedMesh ref={meshRef} args={[geometry, material, instances.length]} castShadow receiveShadow />
}

const getSegments = (points: readonly RouteWorldPoint[]): SegmentDecoration[] =>
  points.slice(0, -1).map((point, index) => {
    const next = points[index + 1]
    const dx = next.x - point.x
    const dz = next.z - point.z
    return {
      angle: Math.atan2(dx, dz),
      length: Math.hypot(dx, dz),
      midpoint: {
        x: (point.x + next.x) / 2,
        y: (point.y + next.y) / 2,
        z: (point.z + next.z) / 2,
      },
    }
  })





const RoadMarkings = ({ points, samples, paint }: { points: readonly RoadPoint[]; samples: readonly number[]; paint: CanvasTexture }) => {
  const edgeGeometry = useMemo(() => createRoadEdgeGeometry(points, samples), [points, samples])
  const edgeCells = useMemo(() => partitionIndexedGeometry(edgeGeometry), [edgeGeometry])
  const edgeMaterial = useMemo(() => new MeshStandardMaterial({ map: paint, roughness: 0.8, side: DoubleSide }), [paint])
  useEffect(() => () => {
    edgeCells.forEach(({ geometry }) => geometry.dispose())
    edgeGeometry.dispose()
    edgeMaterial.dispose()
  }, [edgeCells, edgeGeometry, edgeMaterial])
  return (
    <group>
      {edgeCells.map(({ key, geometry }) => <mesh key={key} geometry={geometry} material={edgeMaterial} receiveShadow dispose={null} />)}
    </group>
  )
}

const CenterLineMarkings = ({ points, samples, paint }: { points: readonly RoadPoint[]; samples: readonly number[]; paint: CanvasTexture }) => {
  const whiteDashedGeometry = useMemo(() => createWhiteCenterLineGeometry(points, samples), [points, samples])
  const whiteMaterial = useMemo(() => new MeshStandardMaterial({ map: paint, roughness: 0.88, side: DoubleSide }), [paint])
  useEffect(() => () => {
    whiteDashedGeometry.dispose()
    whiteMaterial.dispose()
  }, [whiteDashedGeometry, whiteMaterial])

  return <mesh geometry={whiteDashedGeometry} material={whiteMaterial} receiveShadow />
}

const createGuardrailBoltGeometry = () => new CylinderGeometry(
  GUARDRAIL_GEOMETRY.boltRadiusMeters, GUARDRAIL_GEOMETRY.boltRadiusMeters,
  GUARDRAIL_GEOMETRY.boltDepthMeters, 6,
).rotateZ(Math.PI / 2)

const Guardrails = ({ points, mobile }: { points: readonly RoadPoint[]; mobile: boolean }) => {
  const junctionBarrier = useMemo(() => routeWindowOverlapsRange(points, JUNCTION_GAP.from - 80, JUNCTION_GAP.to + 80)
    ? createJunctionBarrierSegments(points, getRouteSegmentIndex(points)) : [], [points])
  const pulloutBarrier = useMemo(() => routeWindowOverlapsRange(points, ROADSIDE_PULLOUT.from - 1, ROADSIDE_PULLOUT.to + 1)
    ? createRoadsidePulloutBarrier(points, getRouteSegmentIndex(points)) : [], [points])
  const intersectionBarrier = useMemo(() => {
    const index = getRouteSegmentIndex(points)
    const sections = [
      { paths: PLATEAU_INTERSECTION_BARRIERS, gap: PLATEAU_INTERSECTION_GAP },
      { paths: UPPER_JUNCTION_BARRIERS, gap: UPPER_JUNCTION_GAP },
    ]
    const activeSections = sections.filter(({ gap }) => routeWindowOverlapsRange(points, gap.from - 80, gap.to + 80))
    const segments = activeSections.flatMap(({ paths }) => createJunctionBarrierSegments(points, index, paths))
    for (const { paths, gap } of activeSections) for (const [pathIndex, path] of paths.entries()) {
      const side = pathIndex === 0 ? -1 : 1
      for (const [station, endpoint, direction] of [[gap.from, path[0], -1], [gap.to, path[path.length - 1], 1]] as const) {
        const i = points.findIndex(p => p.distanceMeters === station)
        if (i < 0) continue
        const clearance = hasVirtualGuardrailAt(station + direction * 0.01, side)
          ? VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS : GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
        const physical = getGuardrailCenter(points, i, side, clearance)
        const [x, z] = endpoint
        const height = gap === UPPER_JUNCTION_GAP ? getUpperJunctionSurfaceHeight(x, z, points, index) : getJunctionSurfaceHeight(x, z, points, index)
        const outer = { x, z, y: height + GUARDRAIL_GEOMETRY.beamCenterHeightMeters }
        const { midpoint, angle, length } = getSegments([physical, outer])[0]
        if (length > 0.001) segments.push({ position: [midpoint.x, midpoint.y, midpoint.z], angle, length })
      }
    }
    return segments
  }, [points])
  const scene = useThree(state => state.scene)
  const railGroup = useRef<Group>(null)
  const colliderGroup = useRef<Group>(null)
  const railGeometry = useMemo(() => createGuardrailGeometry(points, true), [points])
  const railCells = useMemo(() => mobile ? railGeometry.cells.map(cell => ({
    ...cell, geometry: compactGeometry(cell.geometry), distant: compactGeometry(cell.distant),
  })) : railGeometry.cells, [railGeometry, mobile])
  const railVisibility = useMemo(() => createGeometryVisibility(
    new Map(railCells.map(({ geometry, distant }) => [geometry, distant])), GUARDRAIL_LOD_DISTANCE_METERS,
  ), [railCells])
  useLayoutEffect(() => {
    const remove = addSceneBeforeRender(scene, (...args) => {
      const [renderer, , camera] = args
      // 視野外の柵も画面内に影を落とすため、描画と影の視野判定は Three.js に任せる。
      if (railGroup.current) railVisibility.update(railGroup.current, camera, renderer.xr.isPresenting, false)
    })
    return () => {
      remove()
      railGroup.current?.children.forEach(child => { child.visible = true })
    }
  }, [scene, railVisibility])
  const railTexture = useMemo(createGalvanizedGuardrailTexture, [])
  const postTexture = useMemo(createGuardrailPostTexture, [])
  const railMaterial = useMemo(() => new MeshStandardMaterial({ map: railTexture, metalness: 0.35, roughness: 0.62, side: DoubleSide }), [railTexture])
  const weatheredTexture = useMemo(createWeatheredGuardrailTexture, [])
  const weatheredMaterial = useMemo(() => new MeshStandardMaterial({ map: weatheredTexture, metalness: 0.18, roughness: 0.82, side: DoubleSide }), [weatheredTexture])
  useEffect(() => () => {
    railCells.forEach(({ geometry, distant }, i) => {
      if (geometry !== railGeometry.cells[i].geometry) geometry.dispose()
      if (distant !== railGeometry.cells[i].distant) distant.dispose()
    })
  }, [railCells, railGeometry])
  useEffect(() => () => {
    railGeometry.cells.forEach(({ geometry, distant }) => { geometry.dispose(); distant.dispose() })
    railGeometry.standard.dispose()
    railGeometry.weathered.dispose()
  }, [railGeometry])
  useEffect(() => () => {
    railMaterial.dispose()
    railTexture.dispose()
    postTexture.dispose()
    weatheredMaterial.dispose()
    weatheredTexture.dispose()
  }, [railMaterial, railTexture, postTexture, weatheredMaterial, weatheredTexture])
  const pointIndexByDistance = useMemo(() => new Map(points.map((point, index) => [point.distanceMeters, index])), [points])
  const assemblies = useMemo(() => {
    const stations = new Map<string, { distanceMeters: number; side: number }>()
    for (const distanceMeters of getGuardrailPostDistances(ROUTE_LENGTH_METERS)) {
      for (const side of [-1, 1]) {
        if (hasGuardrailAt(distanceMeters, side)) stations.set(`${side}:${distanceMeters}`, { distanceMeters, side })
      }
    }
    for (const side of [-1, 1]) {
      for (const distanceMeters of getGuardrailTerminalPostDistances(ROUTE_LENGTH_METERS, side)) {
        stations.set(`${side}:${distanceMeters}`, { distanceMeters, side })
      }
    }
    return [...stations.values()].flatMap(({ distanceMeters, side }) => {
      const pointIndex = pointIndexByDistance.get(distanceMeters)
      if (pointIndex === undefined) return []
      return [{ ...getGuardrailPostAssembly(points, pointIndex, side), distanceMeters, side }]
    })
  }, [points, pointIndexByDistance])
  const posts = useMemo(() => assemblies.map(({ post }) => post), [assemblies])
  const spacers = useMemo(() => assemblies.map(({ spacer }) => spacer), [assemblies])
  const bolts = useMemo(() => assemblies.map(({ bolt }) => bolt), [assemblies])
  const laps = useMemo(() => {
    const standard: BoxInstance[] = [], weathered: BoxInstance[] = []
    for (const { lap, distanceMeters: d, side } of assemblies) {
      const half = GUARDRAIL_LAP_LENGTH_METERS / 2
      if (d % GUARDRAIL_POST_SPACING_METERS !== 0
        || !hasGuardrailAt(d - half, side) || !hasGuardrailAt(d + half, side)) continue
      if (isWeatheredGuardrailAt(d, side)) weathered.push(lap)
      else standard.push(lap)
    }
    return { standard, weathered }
  }, [assemblies])
  const collisionSegments = useMemo(() => {
    const standard = [-1, 1].flatMap((side) => {
      const sampleIndices = getGuardrailSampleIndices(points, side, GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, hasGuardrailCollisionAt)
      const barrierSegments = sampleIndices.slice(0, -1).flatMap((pointIndex, sampleIndex) => {
        const nextPointIndex = sampleIndices[sampleIndex + 1]
        const distanceMeters = (points[pointIndex].distanceMeters + points[nextPointIndex].distanceMeters) / 2
        if (!hasGuardrailCollisionAt(distanceMeters, side) || isSummitVirtualFenceStation(distanceMeters, side)) return []
        const edgeClearanceMeters = hasVirtualGuardrailAt(distanceMeters, side)
          ? VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
          : GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS
        const start = getGuardrailCenter(points, pointIndex, side, edgeClearanceMeters)
        const end = getGuardrailCenter(points, nextPointIndex, side, edgeClearanceMeters)
        return [{ segment: getSegments([start, end])[0] }]
      })
      const transitionSegments = OBSERVED_GUARDRAIL_GAPS
        .filter((gap) => !('virtualCollider' in gap && gap.virtualCollider === false)
          && gap.sides.some((gapSide) => gapSide === side))
        .flatMap((gap) => [gap.fromDistanceMeters, gap.toDistanceMeters].flatMap((distanceMeters) => {
          const pointIndex = pointIndexByDistance.get(distanceMeters)
          if (pointIndex === undefined) return []
          if (hasGuardrailAt(distanceMeters - 0.5, side) === hasGuardrailAt(distanceMeters + 0.5, side)) return []
          const physicalEdge = getGuardrailCenter(points, pointIndex, side)
          const virtualEdge = getGuardrailCenter(points, pointIndex, side, VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS)
          return [{ segment: getSegments([physicalEdge, virtualEdge])[0] }]
        }))
      return [...barrierSegments, ...transitionSegments]
    })
    const summit = routeWindowOverlapsRange(points, 6595.5, 6685)
      ? [-1, 1].flatMap(side => getSegments(getSummitVirtualFencePath(ROAD_RENDER_POINTS, side))) : []
    return [...standard, ...summit.map(segment => ({ segment }))]
  }, [points, pointIndexByDistance])
  useLayoutEffect(() => colliderGroup.current ? cacheStaticSubtree(colliderGroup.current) : undefined,
    [collisionSegments, junctionBarrier, intersectionBarrier, pulloutBarrier])

  return (
    <group>
      <InstancedCylinders
        instances={posts}
        radius={GUARDRAIL_GEOMETRY.postDiameterMeters / 2}
        height={GUARDRAIL_GEOMETRY.postHeightMeters + GUARDRAIL_GEOMETRY.postEmbedMeters}
        color={COLORS.guardrailShadow}
        texture={postTexture}
        maxDistance={GUARDRAIL_GEOMETRY.postVisibleDistanceMeters}
      />
      <InstancedBoxes instances={spacers}
        dimensions={[GUARDRAIL_GEOMETRY.spacerDepthMeters, GUARDRAIL_GEOMETRY.spacerHeightMeters, GUARDRAIL_GEOMETRY.spacerWidthMeters]}
        color={COLORS.guardrailShadow} metalness={0.42} roughness={0.58} maxDistance={GUARDRAIL_GEOMETRY.mountVisibleDistanceMeters} />
      <InstancedBoxes instances={bolts}
        dimensions={[GUARDRAIL_GEOMETRY.boltDepthMeters, GUARDRAIL_GEOMETRY.boltRadiusMeters * 2, GUARDRAIL_GEOMETRY.boltRadiusMeters * 2]}
        createGeometry={createGuardrailBoltGeometry} color={COLORS.guardrail} metalness={0.55} roughness={0.5}
        maxDistance={GUARDRAIL_GEOMETRY.mountVisibleDistanceMeters} />
      <InstancedBoxes instances={laps.standard} dimensions={[0.005, GUARDRAIL_GEOMETRY.beamHeightMeters, GUARDRAIL_LAP_LENGTH_METERS]}
        createGeometry={createGuardrailLapGeometry} color="#ffffff" map={railTexture} metalness={0.35} roughness={0.62}
        maxDistance={GUARDRAIL_GEOMETRY.mountVisibleDistanceMeters} />
      <InstancedBoxes instances={laps.weathered} dimensions={[0.005, GUARDRAIL_GEOMETRY.beamHeightMeters, GUARDRAIL_LAP_LENGTH_METERS]}
        createGeometry={createWeatheredGuardrailLapGeometry} color="#ffffff" map={weatheredTexture} metalness={0.18} roughness={0.82}
        maxDistance={GUARDRAIL_GEOMETRY.mountVisibleDistanceMeters} />
      <group ref={railGroup}>
        {railCells.map(({ key, geometry, distant }) => <mesh key={key} geometry={geometry} material={railMaterial}
          userData={mobile ? { mobileLodGeometry: distant } : undefined}
          castShadow receiveShadow dispose={null} />)}
      </group>
      <mesh geometry={railGeometry.weathered} material={weatheredMaterial} castShadow receiveShadow />
      {/* 固定衝突面は描画対象から外し、親変換が同じ間は子の行列更新を省く。 */}
      <group ref={colliderGroup} visible={false}>
      <RigidBody type="fixed" colliders={false}>
        {[...junctionBarrier, ...intersectionBarrier, ...pulloutBarrier].map(({ position, angle, length }, index) => (
          <CuboidCollider key={`junction-barrier-${index}`}
            args={[0.08, GUARDRAIL_GEOMETRY.beamHeightMeters / 2 + 0.02, (length + 0.15) / 2]}
            position={position} rotation={[0, angle, 0]} />
        ))}
        {collisionSegments.map(({ segment }, index) => (
          <CuboidCollider
            key={`guardrail-collider-${index}`}
            args={[0.08, GUARDRAIL_GEOMETRY.beamHeightMeters / 2 + 0.02, (segment.length + 0.15) / 2]}
            position={[segment.midpoint.x, segment.midpoint.y, segment.midpoint.z]}
            rotation={[0, segment.angle, 0]}
          />
        ))}
      </RigidBody>
      </group>
    </group>
  )
}

const createDelineatorDisc = () => new CylinderGeometry(
  OBSERVED_RAIL_DELINEATORS.reflectorRadiusMeters,
  OBSERVED_RAIL_DELINEATORS.reflectorRadiusMeters,
  0.025,
  16,
).rotateX(Math.PI / 2)

const ObservedRailDelineators = ({ points }: { points: readonly RoadPoint[] }) => {
  const fixture = OBSERVED_RAIL_DELINEATORS
  const placement = useMemo(() => {
    const posts = fixture.reflectorDistancesMeters.flatMap((distanceMeters) => {
      if (!routeWindowContainsDistance(points, distanceMeters)) return []
      const frame = getRouteFrame(points, distanceMeters)
      const pointIndex = findNearestRoutePointIndex(points, distanceMeters)
      if (pointIndex === null) return []
      const center = getGuardrailCenter(points, pointIndex, fixture.side)
      return [{ x: center.x, z: center.z, y: center.y - GUARDRAIL_GEOMETRY.beamCenterHeightMeters, yaw: frame.heading }]
    })
    const board = routeWindowContainsDistance(points, fixture.boardDistanceMeters) ? (() => {
      const frame = getRouteFrame(points, fixture.boardDistanceMeters)
      const offset = getRoadSurfaceWidthAtDistance(fixture.boardDistanceMeters) / 2 + fixture.boardOffsetFromRoadEdgeMeters
      const x = frame.point.x + frame.normal.x * offset * fixture.side
      const z = frame.point.z + frame.normal.z * offset * fixture.side
      const index = getRouteSegmentIndex(points)
      return {
        position: [
          x, getTerrainPlacementHeight(x, z, points, index, getTerrainHeight(x, z, points, index)), z,
        ] as [number, number, number],
        yaw: frame.heading,
      }
    })() : null
    return { posts, board }
  }, [points, fixture])
  const stems = useMemo(() => placement.posts.map(({ x, y, z, yaw }) => ({
    position: [x, y + 0.78, z] as [number, number, number], yaw,
  })), [placement])
  const discs = useMemo(() => placement.posts.flatMap(({ x, y, z, yaw }) => [-1, 1].map((face) => ({
    position: [
      x + Math.sin(yaw) * face * 0.025,
      y + fixture.reflectorHeightMeters,
      z + Math.cos(yaw) * face * 0.025,
    ] as [number, number, number],
    yaw,
    color: new Color(face < 0 ? '#ef821e' : '#e9e8d8'),
  }))), [placement, fixture])

  if (placement.posts.length === 0 && !placement.board) return null
  return (
    <group>
      <InstancedBoxes instances={stems} dimensions={[0.035, 0.20, 0.035]} color="#777e79" metalness={0.45} />
      <InstancedBoxes instances={discs} dimensions={[1, 1, 1]} color="#ffffff" roughness={0.45} createGeometry={createDelineatorDisc} />
      {placement.board && <group position={placement.board.position} rotation={[0, placement.board.yaw, 0]}>
        <mesh position={[0, 0.78, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.035, 1.56, 8]} />
          <meshStandardMaterial color="#777e79" metalness={0.4} roughness={0.65} />
        </mesh>
        <mesh position={[0, 1.56, 0]} castShadow>
          <boxGeometry args={[0.64, 0.64, 0.045]} />
          <meshStandardMaterial color="#dedfd6" roughness={0.75} />
        </mesh>
        {[-0.15, 0.15].map((x) => (
          <group key={x} position={[x, 1.56, -0.028]}>
            {[-1, 1].map((half) => (
              <mesh key={half} position={[0, half * 0.14, 0]} rotation={[0, 0, half * 0.42]}>
                <boxGeometry args={[0.105, 0.34, 0.012]} />
                <meshBasicMaterial color="#cf3b2b" />
              </mesh>
            ))}
          </group>
        ))}
      </group>}
    </group>
  )
}

const RoadsideMarkers = ({ points }: { points: readonly RoadPoint[] }) => {
  const markers = useMemo(() => points.flatMap((point, index) => {
    if (point.distanceMeters % 40 !== 20) return []
    const normal = getRouteNormal(points, index)
    const side = Math.floor(point.distanceMeters / 40) % 2 === 0 ? 1 : -1
    const offset = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2 + 0.72
    const position: [number, number, number] = [point.x + normal.x * offset * side, point.y, point.z + normal.z * offset * side]
    if (isNearJunctionArea(position[0], position[2], 0.2)
      || isNearJunctionArea(position[0], position[2], 0.2, UPPER_JUNCTION_RINGS)) return []
    return [
      { position: [position[0], position[1] + 0.38, position[2]] as [number, number, number] },
      { position: [position[0], position[1] + 0.66, position[2]] as [number, number, number], scale: [1, 1, 1] as [number, number, number] },
    ]
  }), [points])
  const posts = useMemo(() => markers.filter((_, index) => index % 2 === 0), [markers])
  const reflectors = useMemo(() => markers.filter((_, index) => index % 2 === 1), [markers])

  return (
    <group>
      <InstancedBoxes instances={posts} dimensions={[0.12, 0.76, 0.12]} color={COLORS.roadsideMarker} />
      <InstancedBoxes instances={reflectors} dimensions={[0.16, 0.14, 0.08]} color={COLORS.roadsideReflector} roughness={0.7} />
    </group>
  )
}

const CurveWarningSigns = ({ points }: { points: readonly RoadPoint[] }) => {
  const signs = useMemo(
    () => OBSERVED_CURVE_FIXTURE.chevronBoardDistancesMeters
      .filter(distanceMeters => routeWindowContainsDistance(points, distanceMeters, 8))
      .map((distanceMeters) => {
        const frame = getRouteFrame(points, distanceMeters)
        const before = getRouteFrame(points, distanceMeters - 4)
        const after = getRouteFrame(points, distanceMeters + 4)
        const turn = Math.atan2(Math.sin(after.heading - before.heading), Math.cos(after.heading - before.heading))
        const side = OBSERVED_CURVE_FIXTURE.side
        const offset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + 0.95
        return {
          distanceMeters,
          rotation: frame.heading,
          position: [
            frame.point.x + frame.normal.x * offset * side,
            frame.point.y,
            frame.point.z + frame.normal.z * offset * side,
          ] as [number, number, number],
          side,
          arrowDirection: turn < 0 ? -1 : 1,
        }
      }),
    [points],
  )

  return (
    <group>
      {signs.map((sign) => (
        <group key={`curve-warning-${sign.distanceMeters}`} position={sign.position} rotation={[0, sign.rotation, 0]}>
          <mesh position={[0, 0.72, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.035, 1.44, 6]} />
            <meshStandardMaterial color={COLORS.guardrailShadow} roughness={0.85} />
          </mesh>
          <mesh position={[0, 1.62, 0]} castShadow>
            <boxGeometry args={[1.45, 0.78, 0.08]} />
            <meshBasicMaterial color="#d53a2e" />
          </mesh>
          <mesh position={[0, 1.62, -0.052]}>
            <boxGeometry args={[1.31, 0.64, 0.022]} />
            <meshStandardMaterial color="#f4f0e7" roughness={0.82} />
          </mesh>
          {[-0.4, 0, 0.4].map((arrowX, arrowIndex) => (
            <group key={`chevron-${arrowIndex}`} position={[arrowX, 1.62, -0.075]} scale={[0.55, 0.55, 1]}>
              <mesh position={[0, 0.16, 0]} rotation={[0, 0, -sign.arrowDirection * 0.36]}>
                <boxGeometry args={[0.72, 0.16, 0.025]} />
                <meshBasicMaterial color="#d53a2e" />
              </mesh>
              <mesh position={[0, -0.16, 0]} rotation={[0, 0, sign.arrowDirection * 0.36]}>
                <boxGeometry args={[0.72, 0.16, 0.025]} />
                <meshBasicMaterial color="#d53a2e" />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  )
}

const ObservedPerformingArtsParkSign = ({ points }: { points: readonly RoadPoint[] }) => {
  const sign = OBSERVED_PERFORMING_ARTS_PARK_SIGN
  const placement = useMemo(() => {
    const frame = getRouteFrame(points, sign.distanceMeters)
    const x = frame.point.x + frame.normal.x * sign.poleOffsetMeters * sign.side
    const z = frame.point.z + frame.normal.z * sign.poleOffsetMeters * sign.side
    const ground = getTerrainHeight(x, z, points, getRouteSegmentIndex(points)).height
    return { position: [frame.point.x, frame.point.y, frame.point.z] as [number, number, number],
      heading: frame.heading, groundOffset: ground - frame.point.y }
  }, [points, sign])
  const texture = useMemo(makePerformingArtsParkSignTexture, [])
  useEffect(() => () => texture?.dispose(), [texture])
  // 進行方向左側の柱をローカルXの正方向へ置く。
  const poleX = -sign.side * sign.poleOffsetMeters
  const boardX = -sign.side * sign.boardOffsetMeters
  const poleTop = sign.boardCenterHeightMeters + sign.boardHeightMeters / 2 + 0.16
  return (
    <group position={placement.position} rotation={[0, placement.heading, 0]}>
      <mesh position={[poleX, (placement.groundOffset + poleTop) / 2, 0]} castShadow>
        <cylinderGeometry args={[0.085, 0.11, poleTop - placement.groundOffset + 0.3, 10]} />
        <meshStandardMaterial color="#92998f" metalness={0.45} roughness={0.65} />
      </mesh>
      <mesh position={[(poleX + boardX) / 2, poleTop - 0.08, 0.06]} castShadow>
        <boxGeometry args={[Math.abs(poleX - boardX) + 0.18, 0.13, 0.13]} />
        <meshStandardMaterial color="#92998f" metalness={0.45} roughness={0.65} />
      </mesh>
      <mesh position={[boardX, sign.boardCenterHeightMeters, 0]} castShadow>
        <boxGeometry args={[sign.boardWidthMeters, sign.boardHeightMeters, 0.08]} />
        <meshStandardMaterial color="#a8b0a5" metalness={0.25} roughness={0.75} />
      </mesh>
      {texture && <mesh position={[boardX, sign.boardCenterHeightMeters, -0.045]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[sign.boardWidthMeters, sign.boardHeightMeters]} />
        <meshBasicMaterial map={texture} side={FrontSide} toneMapped={false} />
      </mesh>}
    </group>
  )
}

const ObservedTheatreMuseumSign = ({ points }: { points: readonly RoadPoint[] }) => {
  const sign = OBSERVED_THEATRE_MUSEUM_SIGN
  const frame = useMemo(() => getRouteFrame(points, sign.distanceMeters), [points, sign.distanceMeters])
  const position = useMemo<[number, number, number]>(() => {
    const originalX = frame.point.x + frame.normal.x * sign.lateralOffsetMeters * sign.side
    const originalZ = frame.point.z + frame.normal.z * sign.lateralOffsetMeters * sign.side
    const index = getRouteSegmentIndex(points)
    const [x, z] = getJunctionVergePoint(originalX, originalZ, sign.widthMeters / 2 + 0.3, points, index)
    const ground = getTerrainHeight(x, z, points, index)
    return [x, ground.height, z]
  }, [frame, points, sign.lateralOffsetMeters, sign.side])
  const texture = useMemo(makeTheatreMuseumSignTexture, [])
  useEffect(() => () => texture?.dispose(), [texture])
  const postBottoms = useMemo(() => {
    const yaw = frame.heading + sign.faceYawOffsetRadians
    const index = getRouteSegmentIndex(points)
    return [-1, 1].map(side => {
      const x = position[0] + Math.cos(yaw) * side * 1.03
      const z = position[2] - Math.sin(yaw) * side * 1.03
      return getSignPostBottom(position[1], getTerrainHeight(x, z, points, index).height)
    })
  }, [frame.heading, sign.faceYawOffsetRadians, points, position])

  return (
    <group position={position} rotation={[0, frame.heading + sign.faceYawOffsetRadians, 0]}>
      {[-1, 1].map((side, i) => (
        <mesh key={side} position={[side * 1.03, (2.65 + postBottoms[i]) / 2, 0]} castShadow>
          <boxGeometry args={[0.085, 2.65 - postBottoms[i], 0.085]} />
          <meshStandardMaterial color="#a6a79a" roughness={0.82} metalness={0.18} />
        </mesh>
      ))}
      <mesh position={[0, sign.centerHeightMeters, 0]} castShadow>
        <boxGeometry args={[sign.widthMeters, sign.heightMeters, 0.075]} />
        <meshStandardMaterial color="#65806a" roughness={0.86} metalness={0.12} />
      </mesh>
      {texture && (
        <mesh position={[0, sign.centerHeightMeters, 0.039]}>
          <planeGeometry args={[sign.widthMeters * 0.99, sign.heightMeters * 0.98]} />
          <meshBasicMaterial map={texture} side={FrontSide} toneMapped={false} />
        </mesh>
      )}
    </group>
  )
}

const makeVerticalRoadsideSignTexture = (columns: readonly string[]) => {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 576
  const context = canvas.getContext('2d')
  if (!context) return null

  context.fillStyle = '#f4f4eb'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#285f91'
  context.lineWidth = 12
  context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16)
  context.strokeStyle = '#285f91'
  context.lineWidth = 3
  context.strokeRect(20, 20, canvas.width - 40, canvas.height - 40)
  context.fillStyle = '#245b8c'
  context.font = 'bold 54px sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'

  const drawVerticalColumn = (text: string, x: number, startY: number) => {
    Array.from(text).forEach((character, index) => {
      const y = startY + index * 72
      if (character === 'ー') {
        context.save()
        context.translate(x, y)
        context.rotate(Math.PI / 2)
        context.fillText(character, 0, 0)
        context.restore()
      } else {
        context.fillText(character, x, y)
      }
    })
  }

  drawVerticalColumn(columns[0] ?? '', 226, 146)
  drawVerticalColumn(columns[1] ?? '', 102, 74)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const ObservedRoadsideCautionSign = ({ points, sign }: { points: readonly RoadPoint[]; sign: typeof OBSERVED_ROADSIDE_CAUTION_SIGNS[number] }) => {
  const { distanceMeters, side, text } = sign
  const frame = useMemo(() => getRouteFrame(points, distanceMeters), [points, distanceMeters])
  const texture = useMemo(() => makeVerticalRoadsideSignTexture(text), [text])
  useEffect(() => () => texture?.dispose(), [texture])
  const offset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + 0.72
  const position: [number, number, number] = [
    frame.point.x + frame.normal.x * offset * side,
    frame.point.y,
    frame.point.z + frame.normal.z * offset * side,
  ]

  return (
    <group position={position} rotation={[0, frame.heading + Math.PI, 0]}>
      <mesh position={[0, 0.92, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.045, 1.84, 7]} />
        <meshStandardMaterial color="#777c7d" roughness={0.86} metalness={0.12} />
      </mesh>
      <mesh position={[0, 1.78, 0]} castShadow>
        <boxGeometry args={[0.55, 0.98, 0.07]} />
        <meshStandardMaterial color="#f4f4eb" roughness={0.82} />
      </mesh>
      {texture && (
        <mesh position={[0, 1.78, 0.041]}>
          <planeGeometry args={[0.50, 0.92]} />
          <meshBasicMaterial map={texture} side={FrontSide} toneMapped={false} />
        </mesh>
      )}
    </group>
  )
}

const makeSpeedLimitSignTexture = (speedKph: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) return null

  drawSpeedLimitSign(context, speedKph)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const WarningSignPlate = ({ position, radius = 0.36 }: { position: [number, number, number]; radius?: number }) => {
  const geometry = useMemo(() => createWarningSignPlateGeometry(radius), [radius])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} position={position} castShadow receiveShadow>
      <meshStandardMaterial color="#858b88" roughness={0.78} metalness={0.3} />
    </mesh>
  )
}

const SpeedLimitSignAssembly = ({ x = 0, texture }: { x?: number; texture: Texture | null }) => {
  const s = SPEED_SIGN_ASSEMBLY
  const postBottom = -0.35
  const mount = useMemo(createSpeedSignMountGeometry, [])
  useEffect(() => () => mount.dispose(), [mount])
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, (s.postTop + postBottom) / 2, s.postZ]} castShadow>
        <cylinderGeometry args={[0.032, 0.04, s.postTop - postBottom, 7]} />
        <meshStandardMaterial color="#777c7d" roughness={0.86} metalness={0.1} />
      </mesh>
      <mesh position={[0, s.centerY, 0]} geometry={mount} castShadow receiveShadow>
        <meshStandardMaterial color={SPEED_SIGN_COLORS.back} roughness={0.78} metalness={0.25} />
      </mesh>
      {texture && (
        <mesh position={[0, s.centerY, s.faceZ]} receiveShadow>
          <planeGeometry args={[s.faceSize, s.faceSize]} />
          <meshStandardMaterial map={texture} transparent alphaTest={0.08} roughness={0.78} />
        </mesh>
      )}
    </group>
  )
}

const makeCurveWarningTexture = (kind: CurveWarningKind) => {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) return null
  drawCurveWarningSign(context, kind)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const ObservedRoadsideTrafficSignGroup = ({ points }: { points: readonly RoadPoint[] }) => {
  const { distanceMeters, side, speedLimitKph } = OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP
  const frame = useMemo(() => getRouteFrame(points, distanceMeters), [points, distanceMeters])
  const speedTexture = useMemo(() => makeSpeedLimitSignTexture(speedLimitKph), [speedLimitKph])
  const curveTexture = useMemo(() => makeCurveWarningTexture('curve'), [])
  useEffect(() => () => {
    speedTexture?.dispose()
    curveTexture?.dispose()
  }, [speedTexture, curveTexture])
  const offset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + 0.95
  const position: [number, number, number] = [
    frame.point.x + frame.normal.x * offset * side,
    frame.point.y,
    frame.point.z + frame.normal.z * offset * side,
  ]

  return (
    <group position={position} rotation={[0, frame.heading + Math.PI, 0]}>
      <SpeedLimitSignAssembly x={-0.43} texture={speedTexture} />
      <mesh position={[0.43, 1.05, -0.045]} castShadow>
        <cylinderGeometry args={[0.028, 0.036, 2.1, 7]} />
        <meshStandardMaterial color="#777c7d" roughness={0.86} metalness={0.1} />
      </mesh>
      <WarningSignPlate position={[0.43, 2.02, 0]} />
      {curveTexture && (
        <mesh position={[0.43, 2.02, 0.021]} receiveShadow>
          <planeGeometry args={[0.74, 0.74]} />
          <meshStandardMaterial map={curveTexture} transparent alphaTest={0.08} roughness={0.78} />
        </mesh>
      )}
    </group>
  )
}

const ObservedRoadsideSpeedLimitSign = ({ points, sign }: { points: readonly RoadPoint[]; sign: typeof OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS[number] }) => {
  const { distanceMeters, side, speedLimitKph } = sign
  const frame = useMemo(() => getRouteFrame(points, distanceMeters), [points, distanceMeters])
  const texture = useMemo(() => makeSpeedLimitSignTexture(speedLimitKph), [speedLimitKph])
  useEffect(() => () => texture?.dispose(), [texture])
  const offset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + 0.95
  const position: [number, number, number] = [
    frame.point.x + frame.normal.x * offset * side,
    frame.point.y,
    frame.point.z + frame.normal.z * offset * side,
  ]

  return (
    <group position={position} rotation={[0, frame.heading + Math.PI, 0]}>
      <SpeedLimitSignAssembly texture={texture} />
    </group>
  )
}

const ObservedRoadsideDoubleBendWarningSign = ({ points }: { points: readonly RoadPoint[] }) => {
  const { distanceMeters, side } = OBSERVED_ROADSIDE_DOUBLE_BEND_WARNING_SIGN
  const frame = useMemo(() => getRouteFrame(points, distanceMeters), [points, distanceMeters])
  const texture = useMemo(() => makeCurveWarningTexture('reverse-curve'), [])
  useEffect(() => () => texture?.dispose(), [texture])
  const offset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + 0.95
  const position: [number, number, number] = [
    frame.point.x + frame.normal.x * offset * side,
    frame.point.y,
    frame.point.z + frame.normal.z * offset * side,
  ]

  return (
    <group position={position} rotation={[0, frame.heading + Math.PI, 0]}>
      <mesh position={[0, 1.05, -0.045]} castShadow>
        <cylinderGeometry args={[0.032, 0.04, 2.1, 7]} />
        <meshStandardMaterial color="#777c7d" roughness={0.86} metalness={0.1} />
      </mesh>
      <WarningSignPlate position={[0, 2.02, 0]} />
      {texture && (
        <mesh position={[0, 2.02, 0.021]} receiveShadow>
          <planeGeometry args={[0.74, 0.74]} />
          <meshStandardMaterial map={texture} transparent alphaTest={0.08} roughness={0.78} />
        </mesh>
      )}
    </group>
  )
}

const makeSharpCurveSymbolTexture = () => {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 360
  const context = canvas.getContext('2d')
  if (!context) return null

  const drawDiamond = (centerX: number) => {
    context.beginPath()
    context.moveTo(centerX, 18)
    context.lineTo(centerX + 148, 166)
    context.lineTo(centerX, 314)
    context.lineTo(centerX - 148, 166)
    context.closePath()
    context.fillStyle = '#f5c52d'
    context.fill()
    context.lineWidth = 14
    context.strokeStyle = '#24231e'
    context.stroke()
  }

  drawDiamond(175)
  drawDiamond(465)
  context.strokeStyle = '#1e1e1b'
  context.lineWidth = 29
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  context.moveTo(190, 264)
  context.lineTo(190, 144)
  context.lineTo(128, 144)
  context.stroke()
  context.beginPath()
  context.moveTo(433, 267)
  context.lineTo(433, 217)
  context.lineTo(492, 217)
  context.lineTo(492, 158)
  context.stroke()
  context.beginPath()
  context.moveTo(468, 184)
  context.lineTo(492, 157)
  context.lineTo(516, 184)
  context.stroke()
  context.beginPath()
  context.moveTo(162, 116)
  context.lineTo(127, 144)
  context.lineTo(162, 173)
  context.stroke()

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const makeSharpCurveTextTexture = () => {
  const canvas = document.createElement('canvas')
  canvas.width = 192
  canvas.height = 512
  const context = canvas.getContext('2d')
  if (!context) return null

  context.fillStyle = '#f4f2e9'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#c43d33'
  context.lineWidth = 9
  context.strokeRect(6, 6, canvas.width - 12, canvas.height - 12)
  context.fillStyle = '#bd382e'
  context.font = 'bold 78px sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  Array.from('急カーブ').forEach((character, index) => {
    const x = canvas.width / 2
    const y = 66 + index * 94
    if (character === 'ー') {
      context.save()
      context.translate(x, y)
      context.rotate(Math.PI / 2)
      context.fillText(character, 0, 0)
      context.restore()
    } else {
      context.fillText(character, x, y)
    }
  })

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const ObservedSharpCurveSigns = ({ points }: { points: readonly RoadPoint[] }) => {
  const { distanceMeters, side } = OBSERVED_SHARP_CURVE_SIGN
  const frame = useMemo(() => getRouteFrame(points, distanceMeters), [points, distanceMeters])
  const symbolTexture = useMemo(() => makeSharpCurveSymbolTexture(), [])
  const textTexture = useMemo(() => makeSharpCurveTextTexture(), [])
  useEffect(() => () => {
    symbolTexture?.dispose()
    textTexture?.dispose()
  }, [symbolTexture, textTexture])
  const offset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + 0.72
  const position: [number, number, number] = [
    frame.point.x + frame.normal.x * offset * side,
    frame.point.y,
    frame.point.z + frame.normal.z * offset * side,
  ]

  return (
    <group position={position} rotation={[0, frame.heading + Math.PI, 0]}>
      {[-0.2, 0.2].map((x) => (
        <mesh key={`sharp-curve-post-${x}`} position={[x, 1.42, -0.045]} castShadow>
          <cylinderGeometry args={[0.026, 0.034, 2.84, 6]} />
          <meshStandardMaterial color="#777c7d" roughness={0.86} metalness={0.1} />
        </mesh>
      ))}
      {[-0.2, 0.2].map((x) => (
        <group key={`sharp-curve-text-${x}`} position={[x, 1.28, 0.015]}>
          <mesh castShadow>
            <boxGeometry args={[0.34, 0.92, 0.055]} />
            <meshStandardMaterial color="#f4f2e9" roughness={0.82} />
          </mesh>
          {textTexture && (
            <mesh position={[0, 0, 0.031]}>
              <planeGeometry args={[0.30, 0.86]} />
              <meshBasicMaterial map={textTexture} toneMapped={false} />
            </mesh>
          )}
        </group>
      ))}
      <WarningSignPlate position={[-0.267, 2.506, -0.003]} radius={0.28} />
      <WarningSignPlate position={[0.267, 2.506, 0.003]} radius={0.28} />
      {symbolTexture && (
        <mesh position={[0, 2.48, 0.025]} receiveShadow>
          <planeGeometry args={[1.18, 0.68]} />
          <meshStandardMaterial map={symbolTexture} transparent alphaTest={0.08} roughness={0.78} />
        </mesh>
      )}
    </group>
  )
}

const makePavementNumberTextureInSlices = async (text: string, color: string, seed: number, signal: AbortSignal) => {
  const startedAt = performance.now()
  const trace = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('frame-trace')
  const record = (phase: string, from: number, to: number) => {
    if (trace) performance.measure(`xrift-pavement-${phase}-${seed}`, { start: from, end: to })
  }
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null

  let phaseStartedAt = performance.now()
  drawPavementNumber(context, text, color, canvas.width)
  record('draw', phaseStartedAt, performance.now())
  phaseStartedAt = performance.now()
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  record('readback', phaseStartedAt, performance.now())
  phaseStartedAt = performance.now()
  await applyPavementNumberWearInSlices(image.data, canvas.width, canvas.height, seed,
    { maxSliceMs: 2, signal })
  record('wear', phaseStartedAt, performance.now())
  if (signal.aborted) return null
  phaseStartedAt = performance.now()
  context.putImageData(image, 0, 0)
  record('upload', phaseStartedAt, performance.now())
  record('total', startedAt, performance.now())

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const ObservedPavementNumber = ({ road, marking }: { road: BufferGeometry; marking: typeof OBSERVED_PAVEMENT_NUMBER_MARKINGS[number] }) => {
  const { text, color } = marking
  const geometry = useMemo(() => createPavementNumberGeometry(road, marking), [road, marking])
  const [texture, setTexture] = useState<CanvasTexture | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setTexture(null)
    void makePavementNumberTextureInSlices(text, color, marking.distanceMeters, controller.signal)
      .then(result => {
        if (controller.signal.aborted) result?.dispose()
        else setTexture(result)
      })
      .catch(error => {
        if (!controller.signal.aborted) console.error('路面数字の分割生成に失敗しました', error)
      })
    return () => controller.abort()
  }, [text, color, marking.distanceMeters])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => texture?.dispose(), [texture])

  return (
    <mesh geometry={geometry} receiveShadow renderOrder={2}>
      {texture && <meshStandardMaterial map={texture} transparent alphaTest={0.08} depthWrite={false}
        roughness={0.9} side={DoubleSide} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />}
    </mesh>
  )
}

const createPavementDiagonalStripeGeometry = (points: readonly RoadPoint[]) => {
  const markings = [OBSERVED_PAVEMENT_DIAGONAL_STRIPES, ...OBSERVED_PAVEMENT_WARNING_STRIPES, OBSERVED_YELLOW_PAVEMENT_STRIPES, OBSERVED_SHARP_CURVE_HATCHING]
  const positionAt = (distanceMeters: number, lateralOffsetMeters: number): [number, number, number] => {
    const frame = getRouteFrame(points, distanceMeters)
    return [
      frame.point.x + frame.normal.x * lateralOffsetMeters,
      getPaintSurfaceHeight(points, frame, lateralOffsetMeters, 0.045),
      frame.point.z + frame.normal.z * lateralOffsetMeters,
    ]
  }
  const vertices: number[] = []
  const vertexColors: number[] = []
  const indices: number[] = []
  markings.filter(marking => routeWindowContainsDistance(points, marking.centerDistanceMeters,
    marking.count * marking.spacingMeters / 2 + 4)).forEach((marking) => {
    const laneWidthMeters = getRoadWidthAtDistance(marking.centerDistanceMeters) / 2
    const firstDistanceMeters = marking.centerDistanceMeters - ((marking.count - 1) * marking.spacingMeters) / 2

    for (let index = 0; index < marking.count; index += 1) {
      const distanceMeters = firstDistanceMeters + index * marking.spacingMeters
      const innerDistanceMeters = distanceMeters - marking.side * marking.diagonalOffsetMeters / 2
      const outerDistanceMeters = distanceMeters + marking.side * marking.diagonalOffsetMeters / 2
      const halfStripeWidthMeters = marking.stripeWidthMeters / 2
      const lateralOffsetMeters = marking.side * laneWidthMeters
      const stripeVertices = [
        ...positionAt(innerDistanceMeters - halfStripeWidthMeters, 0),
        ...positionAt(outerDistanceMeters - halfStripeWidthMeters, lateralOffsetMeters),
        ...positionAt(innerDistanceMeters + halfStripeWidthMeters, 0),
        ...positionAt(outerDistanceMeters + halfStripeWidthMeters, lateralOffsetMeters),
      ]
      const baseVertex = vertices.length / 3
      vertices.push(...stripeVertices)
      const color = new Color(marking.color)
      for (let vertexIndex = 0; vertexIndex < stripeVertices.length / 3; vertexIndex += 1) {
        vertexColors.push(color.r, color.g, color.b)
      }
      indices.push(baseVertex, baseVertex + 1, baseVertex + 2, baseVertex + 2, baseVertex + 1, baseVertex + 3)
    }
  })

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(vertexColors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const ObservedPavementDiagonalStripes = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createPavementDiagonalStripeGeometry(points), [points])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial transparent opacity={0.88} depthWrite={false} toneMapped={false} side={DoubleSide} vertexColors />
    </mesh>
  )
}

const createPavementChevronGeometry = (points: readonly RoadPoint[]) => {
  const vertices: number[] = []
  const indices: number[] = []
  const colors: number[] = []
  const positionAt = (distanceMeters: number, lateralOffsetMeters: number): [number, number, number] => {
    const frame = getRouteFrame(points, distanceMeters)
    return [
      frame.point.x + frame.normal.x * lateralOffsetMeters,
      getPaintSurfaceHeight(points, frame, lateralOffsetMeters, 0.048),
      frame.point.z + frame.normal.z * lateralOffsetMeters,
    ]
  }

  for (const chevron of OBSERVED_PAVEMENT_CHEVRONS.filter(item => routeWindowContainsDistance(points,
    item.centerDistanceMeters, item.count * item.spacingMeters / 2 + item.depthMeters))) {
    const laneHalfWidth = getRoadWidthAtDistance(chevron.centerDistanceMeters) / 2
    const firstDistance = chevron.centerDistanceMeters - ((chevron.count - 1) * chevron.spacingMeters) / 2
    for (let index = 0; index < chevron.count; index += 1) {
      const distanceMeters = firstDistance + index * chevron.spacingMeters
      const tipDistance = distanceMeters + chevron.depthMeters / 2
      const innerLaneOffset = chevron.side * laneHalfWidth / 2
      const outerLaneOffset = chevron.side * laneHalfWidth
      const appendArm = (start: [number, number], end: [number, number]) => {
        const alongDistance = end[0] - start[0]
        const alongSide = end[1] - start[1]
        const segmentLength = Math.hypot(alongDistance, alongSide)
        const halfStripeWidth = chevron.stripeWidthMeters / 2
        const perpendicularDistance = -alongSide / segmentLength * halfStripeWidth
        const perpendicularSide = alongDistance / segmentLength * halfStripeWidth
        const baseVertex = vertices.length / 3
        vertices.push(
          ...positionAt(start[0] + perpendicularDistance, start[1] + perpendicularSide),
          ...positionAt(end[0] + perpendicularDistance, end[1] + perpendicularSide),
          ...positionAt(start[0] - perpendicularDistance, start[1] - perpendicularSide),
          ...positionAt(end[0] - perpendicularDistance, end[1] - perpendicularSide),
        )
        const color = new Color(chevron.color)
        for (let vertexIndex = 0; vertexIndex < 4; vertexIndex += 1) colors.push(color.r, color.g, color.b)
        indices.push(baseVertex, baseVertex + 1, baseVertex + 2, baseVertex + 2, baseVertex + 1, baseVertex + 3)
      }
      appendArm([distanceMeters - chevron.depthMeters / 2, 0], [tipDistance, innerLaneOffset])
      appendArm([tipDistance, innerLaneOffset], [distanceMeters - chevron.depthMeters / 2, outerLaneOffset])
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const ObservedPavementChevrons = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createPavementChevronGeometry(points), [points])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial transparent opacity={0.9} depthWrite={false} toneMapped={false} side={DoubleSide} vertexColors />
    </mesh>
  )
}

const AerialRoadChevrons = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createAerialRoadChevronGeometry(points), [points])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial color="#e6e4d8" transparent opacity={0.9} depthWrite={false} toneMapped={false} side={DoubleSide} />
    </mesh>
  )
}

const AerialCurveMarkings = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createAerialCurveMarkingGeometry(points, getRouteSegmentIndex(points)), [points])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial transparent opacity={0.9} depthWrite={false} toneMapped={false} side={DoubleSide} vertexColors />
    </mesh>
  )
}

const AerialRoadLettering = ({ points, section }: { points: readonly RoadPoint[]; section: AerialLetteringSection }) => {
  const geometry = useMemo(() => createAerialRoadLetteringGeometry(points, getRouteSegmentIndex(points), section), [points, section])
  const texture = useMemo(() => createAerialRoadLetteringTexture(section), [section])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial map={texture} color="#d3d2c8" transparent opacity={0.9} alphaTest={0.02} depthWrite={false} roughness={1} side={DoubleSide} />
    </mesh>
  )
}

const AerialRoadMedian = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createAerialMedianGeometry(points), [points])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.88} side={DoubleSide} />
    </mesh>
  )
}

const SummitApproachMarkings = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createSummitApproachMarkings(points), [points])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh geometry={geometry} receiveShadow>
    <meshStandardMaterial color="#dedbd2" roughness={0.88} side={DoubleSide} />
  </mesh>
}

const ObservedParkwayCrosswalk = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createSummitCrosswalkGeometry(points), [points])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial color="#eeeae2" transparent opacity={0.92} depthWrite={false} toneMapped={false} side={DoubleSide} />
    </mesh>
  )
}

const createObservedPavementDirectionArrowGeometry = (points: readonly RoadPoint[]) => {
  const vertices: number[] = []
  const indices: number[] = []
  const heightOffset = 0.052
  const positionAt = (distanceMeters: number, lateralOffsetMeters: number): [number, number, number] => {
    const frame = getRouteFrame(points, distanceMeters)
    return [
      frame.point.x + frame.normal.x * lateralOffsetMeters,
      getPaintSurfaceHeight(points, frame, lateralOffsetMeters, heightOffset),
      frame.point.z + frame.normal.z * lateralOffsetMeters,
    ]
  }

  OBSERVED_PAVEMENT_DIRECTION_ARROWS.filter(arrow => routeWindowContainsDistance(points, arrow.distanceMeters, 4)).forEach((arrow) => {
    const lateralCenter = arrow.side * getRoadWidthAtDistance(arrow.distanceMeters) / 4
    const direction = arrow.direction
    const baseVertex = vertices.length / 3
    vertices.push(
      ...positionAt(arrow.distanceMeters - direction * 1.05, lateralCenter - 0.16),
      ...positionAt(arrow.distanceMeters + direction * 0.25, lateralCenter - 0.16),
      ...positionAt(arrow.distanceMeters - direction * 1.05, lateralCenter + 0.16),
      ...positionAt(arrow.distanceMeters + direction * 0.25, lateralCenter + 0.16),
      ...positionAt(arrow.distanceMeters + direction * 0.22, lateralCenter - 0.55),
      ...positionAt(arrow.distanceMeters + direction * 1.05, lateralCenter),
      ...positionAt(arrow.distanceMeters + direction * 0.22, lateralCenter + 0.55),
    )
    indices.push(
      baseVertex, baseVertex + 1, baseVertex + 2,
      baseVertex + 2, baseVertex + 1, baseVertex + 3,
      baseVertex + 4, baseVertex + 5, baseVertex + 6,
    )
  })

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const ObservedPavementDirectionArrows = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createObservedPavementDirectionArrowGeometry(points), [points])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial color="#eeeae2" transparent opacity={0.92} depthWrite={false} toneMapped={false} side={DoubleSide} />
    </mesh>
  )
}

const ObservedTheatronJunctionOutlines = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createTheatronJunctionOutlineGeometry(points), [points])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial color="#eeeae2" transparent opacity={0.9} depthWrite={false} toneMapped={false} side={DoubleSide} />
    </mesh>
  )
}

const createObservedJunctionChannelizingGeometry = (points: readonly RoadPoint[]) => {
  const vertices: number[] = []
  const indices: number[] = []
  const channelizing = OBSERVED_JUNCTION_CHANNELIZING_STRIPES
  const positionAt = (distanceMeters: number, lateralOffsetMeters: number): [number, number, number] => {
    const frame = getRouteFrame(points, distanceMeters)
    return [
      frame.point.x + frame.normal.x * lateralOffsetMeters,
      getPaintSurfaceHeight(points, frame, lateralOffsetMeters, 0.055),
      frame.point.z + frame.normal.z * lateralOffsetMeters,
    ]
  }

  for (let stripeIndex = 0; stripeIndex < channelizing.count; stripeIndex += 1) {
    const centerDistance = channelizing.firstDistanceMeters + stripeIndex * channelizing.spacingMeters
    const halfWidth = channelizing.stripeWidthMeters / 2
    const diagonal = channelizing.diagonalOffsetMeters * channelizing.side
    const innerOffset = channelizing.innerOffsetMeters * channelizing.side
    const outerOffset = channelizing.outerOffsetMeters * channelizing.side
    const baseVertex = vertices.length / 3
    vertices.push(
      ...positionAt(centerDistance - halfWidth - diagonal / 2, innerOffset),
      ...positionAt(centerDistance - halfWidth + diagonal / 2, outerOffset),
      ...positionAt(centerDistance + halfWidth - diagonal / 2, innerOffset),
      ...positionAt(centerDistance + halfWidth + diagonal / 2, outerOffset),
    )
    indices.push(baseVertex, baseVertex + 1, baseVertex + 2, baseVertex + 2, baseVertex + 1, baseVertex + 3)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const ObservedJunctionChannelizing = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createObservedJunctionChannelizingGeometry(points), [points])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial color="#f0eee5" transparent opacity={0.9} depthWrite={false} toneMapped={false} side={DoubleSide} />
    </mesh>
  )
}

const createObservedJunctionIslandGeometry = (
  points: readonly RoadPoint[],
  routeSegmentIndex: ReturnType<typeof getRouteSegmentIndex>,
) => {
  const vertices: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const island = OBSERVED_JUNCTION_LANDSCAPED_ISLAND
  const positionAt = (distanceMeters: number, lateralOffsetMeters: number, heightOffsetMeters: number): [number, number, number] => {
    const frame = getRouteFrame(points, distanceMeters)
    const x = frame.point.x + frame.normal.x * lateralOffsetMeters * island.side
    const z = frame.point.z + frame.normal.z * lateralOffsetMeters * island.side
    const ground = getTerrainHeight(x, z, points, routeSegmentIndex)
    return [
      x,
      ground.height + heightOffsetMeters,
      z,
    ]
  }
  const tipBase = positionAt(island.tipDistanceMeters, island.tipOffsetMeters, 0.015)
  const innerBase = positionAt(island.baseDistanceMeters, island.baseInnerOffsetMeters, 0.015)
  const outerBase = positionAt(island.baseDistanceMeters, island.baseOuterOffsetMeters, 0.015)
  const tipTop = positionAt(island.tipDistanceMeters, island.tipOffsetMeters, island.raisedHeightMeters)
  const innerTop = positionAt(island.baseDistanceMeters, island.baseInnerOffsetMeters, island.raisedHeightMeters)
  const outerTop = positionAt(island.baseDistanceMeters, island.baseOuterOffsetMeters, island.raisedHeightMeters)

  const appendFace = (faceVertices: Array<[number, number, number]>, colorHex: string, faceIndices: number[]) => {
    const baseVertex = vertices.length / 3
    const color = new Color(colorHex)
    faceVertices.forEach((vertex) => {
      vertices.push(...vertex)
      colors.push(color.r, color.g, color.b)
    })
    indices.push(...faceIndices.map((index) => baseVertex + index))
  }

  appendFace([tipTop, innerTop, outerTop], '#697e4c', [0, 1, 2])
  appendFace([tipBase, innerBase, tipTop, innerTop], '#85877d', [0, 1, 2, 2, 1, 3])
  appendFace([innerBase, outerBase, innerTop, outerTop], '#85877d', [0, 1, 2, 2, 1, 3])
  appendFace([outerBase, tipBase, outerTop, tipTop], '#85877d', [0, 1, 2, 2, 1, 3])

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const ObservedJunctionLandscapedIsland = ({ points }: { points: readonly RoadPoint[] }) => {
  const routeSegmentIndex = useMemo(() => getRouteSegmentIndex(points), [points])
  const geometry = useMemo(() => createObservedJunctionIslandGeometry(points, routeSegmentIndex), [points, routeSegmentIndex])
  const islandMaterial = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }), [])
  const shrubGeometry = useMemo(() => new IcosahedronGeometry(0.58, 1), [])
  const shrubMaterial = useMemo(() => new MeshStandardMaterial({ color: '#52734a', roughness: 1, flatShading: true }), [])
  const shrubPositions = useMemo(() => OBSERVED_JUNCTION_LANDSCAPED_ISLAND.shrubs.map((shrub) => {
    const frame = getRouteFrame(points, shrub.distanceMeters)
    const x = frame.point.x + frame.normal.x * shrub.offsetMeters * OBSERVED_JUNCTION_LANDSCAPED_ISLAND.side
    const z = frame.point.z + frame.normal.z * shrub.offsetMeters * OBSERVED_JUNCTION_LANDSCAPED_ISLAND.side
    const ground = getTerrainHeight(x, z, points, routeSegmentIndex)
    return {
      position: [
        x,
        ground.height + OBSERVED_JUNCTION_LANDSCAPED_ISLAND.raisedHeightMeters + shrub.scale * 0.26,
        z,
      ] as [number, number, number],
      scale: shrub.scale,
    }
  }), [points, routeSegmentIndex])

  useEffect(() => () => {
    geometry.dispose()
    islandMaterial.dispose()
    shrubGeometry.dispose()
    shrubMaterial.dispose()
  }, [geometry, islandMaterial, shrubGeometry, shrubMaterial])

  return (
    <group>
      <RigidBody type="fixed" colliders="trimesh" friction={1} restitution={0}>
        <mesh geometry={geometry} material={islandMaterial} castShadow receiveShadow />
      </RigidBody>
      {shrubPositions.map((shrub, index) => (
        <mesh key={`junction-island-shrub-${index}`} geometry={shrubGeometry} material={shrubMaterial} position={shrub.position} scale={[shrub.scale, shrub.scale * 0.68, shrub.scale * 0.92]} castShadow />
      ))}
    </group>
  )
}

const makeObservedJunctionPedestrianSignTexture = (text: string) => {
  const canvas = document.createElement('canvas')
  canvas.width = 540
  canvas.height = 400
  const context = canvas.getContext('2d')
  if (!context) return null

  context.fillStyle = '#f0ead8'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#604f3c'
  context.lineWidth = 18
  context.strokeRect(9, 9, canvas.width - 18, canvas.height - 18)
  context.fillStyle = '#272c2a'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = 'bold 104px sans-serif'
  context.fillText(text.slice(0, 3), canvas.width / 2, 135)
  context.fillText(text.slice(3), canvas.width / 2, 270)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

const ObservedJunctionPedestrianDetails = ({ points }: { points: readonly RoadPoint[] }) => {
  const fence = OBSERVED_JUNCTION_PEDESTRIAN_FENCE
  const sign = OBSERVED_JUNCTION_PEDESTRIAN_SIGN
  const runs = useMemo(() => getJunctionPedestrianFenceRuns(points), [points])
  const postPoints = useMemo(() => runs.flat(), [runs])
  const baseAt = ([x, z]: readonly [number, number]) => [x, getSummitRoadGroundHeight(points, x, z), z] as const
  const posts = useMemo(() => postPoints.map((point) => {
    const [x, y, z] = baseAt(point)
    return {
      position: [
        x, y + (fence.heightMeters - 0.25) / 2, z,
      ] as [number, number, number],
    }
  }), [fence.heightMeters, points, postPoints])
  const rails = useMemo(() => runs.flatMap((run, runIndex) => run.slice(0, -1).flatMap((from, index) => {
    const [fromX, fromY, fromZ] = baseAt(from)
    const [toX, toY, toZ] = baseAt(run[index + 1])
    const dx = toX - fromX
    const dz = toZ - fromZ
    const length = Math.hypot(dx, dz)
    const center = [
      (fromX + toX) / 2,
      (fromY + toY) / 2,
      (fromZ + toZ) / 2,
    ] as const
    return fence.railHeightsMeters.map((heightMeters, railIndex) => ({
      key: `${runIndex}-${index}-${railIndex}`,
      position: [center[0], center[1] + heightMeters, center[2]] as [number, number, number],
      length,
      heading: Math.atan2(dx, dz),
    }))
  })), [fence.railHeightsMeters, points, runs])
  const signFrame = useMemo(() => getRouteFrame(points, sign.distanceMeters), [points, sign.distanceMeters])
  const signPosition: [number, number, number] = [
    signFrame.point.x + signFrame.normal.x * sign.lateralOffsetMeters * sign.side,
    signFrame.point.y,
    signFrame.point.z + signFrame.normal.z * sign.lateralOffsetMeters * sign.side,
  ]
  const signHeading = signFrame.heading + sign.side * Math.PI / 2
  const signTexture = useMemo(() => makeObservedJunctionPedestrianSignTexture(sign.text), [sign.text])
  const fenceMaterial = useMemo(() => new MeshStandardMaterial({ color: '#f2f0e9', roughness: 0.82 }), [])
  const signMaterial = useMemo(() => new MeshStandardMaterial({ map: signTexture ?? undefined, color: signTexture ? '#ffffff' : '#f0ead8', roughness: 0.9, side: DoubleSide }), [signTexture])

  useEffect(() => () => {
    fenceMaterial.dispose()
    signMaterial.dispose()
    signTexture?.dispose()
  }, [fenceMaterial, signMaterial, signTexture])

  return (
    <group>
      <RigidBody type="fixed" colliders="cuboid">
        {posts.map((post, index) => (
          <mesh key={`junction-fence-post-${index}`} position={post.position} material={fenceMaterial} castShadow>
            <boxGeometry args={[fence.postWidthMeters, fence.heightMeters + 0.25, fence.postWidthMeters]} />
          </mesh>
        ))}
        {rails.map((rail) => (
          <mesh key={`junction-fence-rail-${rail.key}`} position={rail.position} rotation={[0, rail.heading, 0]} material={fenceMaterial} castShadow>
            <boxGeometry args={[fence.railThicknessMeters, fence.railThicknessMeters, rail.length]} />
          </mesh>
        ))}
      </RigidBody>
      <group position={signPosition} rotation={[0, signHeading, 0]}>
        <mesh position={[0, sign.poleHeightMeters / 2, 0]} material={fenceMaterial} castShadow>
          <boxGeometry args={[0.08, sign.poleHeightMeters, 0.08]} />
        </mesh>
        <mesh position={[0, sign.poleHeightMeters, 0]} material={fenceMaterial} castShadow>
          <boxGeometry args={[sign.boardWidthMeters, sign.boardHeightMeters, 0.09]} />
        </mesh>
        <mesh position={[0, sign.poleHeightMeters, 0.047]} material={signMaterial}>
          <planeGeometry args={[sign.boardWidthMeters * 0.9, sign.boardHeightMeters * 0.88]} />
        </mesh>
      </group>
    </group>
  )
}

const createMossPatchGeometry = () => {
  const geometry = new BufferGeometry()
  const positions: number[] = [0, 0, 0]
  const uvs: number[] = [0.5, 0.5]
  const colors: number[] = []
  const indices: number[] = []
  const segments = 8
  const centerColor = [1, 1, 1] as const
  const edgeColor = [1, 1, 1] as const
  colors.push(...centerColor, 0.72)

  for (let ring = 1; ring <= 2; ring += 1) {
    const radius = ring === 1 ? 0.46 : 1
    const alpha = ring === 1 ? 0.58 : 0
    const color = ring === 1 ? centerColor : edgeColor
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2
      const irregularity = 1 + Math.sin(segment * 2.71 + ring * 3.1) * 0.16
      positions.push(Math.cos(angle) * radius * irregularity, Math.sin(angle) * radius * irregularity, 0)
      uvs.push(0.5 + Math.cos(angle) * radius * irregularity * 0.5, 0.5 + Math.sin(angle) * radius * irregularity * 0.5)
      colors.push(...color, alpha)
    }
  }

  for (let segment = 0; segment < segments; segment += 1) {
    const next = (segment + 1) % segments
    indices.push(0, 1 + segment, 1 + next)

    const innerStart = 1 + segment
    const innerNext = 1 + next
    const outerStart = 1 + segments + segment
    const outerNext = 1 + segments + next
    indices.push(innerStart, outerStart, innerNext, innerNext, outerStart, outerNext)
  }

  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 4))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const RetainingWall = ({ points }: { points: readonly RoadPoint[] }) => {
  const mossRef = useRef<InstancedMesh>(null)
  const vineRef = useRef<InstancedMesh>(null)
  const mossGeometry = useMemo(createMossPatchGeometry, [])
  const vineGeometry = useMemo(createWallVineGeometry, [])
  const vineMaterial = useMemo(() => new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 1 }), [])
  const wallTexture = useMemo(createRetainingWallTexture, [])
  const mossTexture = useMemo(createWallMossTexture, [])
  const activeWalls = useMemo(() => RETAINING_WALLS.filter(wall =>
    routeWindowOverlapsRange(points, wall.fromDistanceMeters, wall.toDistanceMeters)), [points])
  const wallMeshes = useMemo(() => activeWalls.map((wall) => createRetainingWallGeometry(points, [wall])), [activeWalls, points])
  const wallColliders = useMemo(() => createRetainingWallColliders(points, activeWalls), [activeWalls, points])
  const wallMaterial = useMemo(() => new MeshStandardMaterial({
    map: wallTexture, vertexColors: true, roughness: 0.96, side: DoubleSide,
  }), [wallTexture])
  const wallCoreMaterial = useMemo(() => new MeshStandardMaterial({
    color: '#625e56', roughness: 1, side: DoubleSide,
  }), [])
  const mossMaterial = useMemo(
    () => new MeshStandardMaterial({ map: mossTexture, vertexColors: true, transparent: true, depthWrite: false, roughness: 1, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }),
    [mossTexture],
  )
  const wallData = useMemo(() => {
    const mossInstances: Array<{ position: [number, number, number]; rotation: Quaternion; scale: [number, number, number]; color: Color }> = []
    const vineMatrices: Matrix4[] = []
    const { fromDistanceMeters, toDistanceMeters, side, retainingWallCourseCount, retainingWallCourseHeightMeters } = OBSERVED_CURVE_FIXTURE
    const wallHeight = retainingWallCourseCount * retainingWallCourseHeightMeters
    const sample = (index: number, salt: number) => {
      const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
      return value - Math.floor(value)
    }

    // 旧歩道橋付近の低い壁にも、道路側へ疎らな苔を置く。
    for (const wall of OBSERVED_LOW_RETAINING_WALLS) {
      if (!('replacesGuardrail' in wall) || !wall.replacesGuardrail
        || !routeWindowOverlapsRange(points, wall.fromDistanceMeters, wall.toDistanceMeters)) continue
      // 草木が壁の上端から部分的に垂れる。寸法と範囲は目視近似。
      for (let cluster = 0; cluster < 6; cluster += 1) {
        for (let plant = 0; plant < 4; plant += 1) {
          const i = cluster * 4 + plant
          const fraction = (cluster + 0.18 + plant * 0.12 + sample(i, 40) * 0.07) / 6
          const distance = wall.fromDistanceMeters + fraction * (wall.toDistanceMeters - wall.fromDistanceMeters)
          const frame = getRetainingWallFrame(points, distance)
          const offset = getRoadSurfaceWidthAtDistance(distance) / 2 + wall.centerOffsetFromRoadEdgeMeters - 0.24
          const position = new Vector3(frame.point.x + frame.normal.x * offset * wall.side,
            frame.point.y - 0.15 + wall.courseCount * wall.courseHeightMeters, frame.point.z + frame.normal.z * offset * wall.side)
          const rotation = new Quaternion().setFromEuler(new Euler(0, frame.heading + wall.side * Math.PI / 2, 0))
          vineMatrices.push(new Matrix4().compose(position, rotation, new Vector3(
            0.75 + sample(i, 41) * 0.45, 0.70 + sample(i, 42) * 0.28, 1,
          )))
        }
      }
      for (let i = 0; i < 72; i += 1) {
        const distanceMeters = wall.fromDistanceMeters + (i + sample(i, 30)) / 72 * (wall.toDistanceMeters - wall.fromDistanceMeters)
        const frame = getRetainingWallFrame(points, distanceMeters)
        const offset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + wall.centerOffsetFromRoadEdgeMeters - 0.228
        const roll = (sample(i, 31) - 0.5) * Math.PI
        const patch = fitWallMossPatch(wall.courseCount * wall.courseHeightMeters,
          0.16 + sample(i, 33) * 0.22, 0.035 + sample(i, 34) * 0.07, roll, sample(i, 32))
        const rotation = new Quaternion().setFromEuler(new Euler(0, frame.heading + wall.side * Math.PI / 2, 0))
          .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll))
        mossInstances.push({
          position: [
            frame.point.x + frame.normal.x * offset * wall.side,
            frame.point.y - 0.15 + patch.center,
            frame.point.z + frame.normal.z * offset * wall.side,
          ],
          rotation, scale: [patch.width, patch.height, 1],
          color: new Color().setHSL(0.24, 0.36, 0.26 + sample(i, 35) * 0.08),
        })
      }
    }

    const mossPatchCount = routeWindowOverlapsRange(points, fromDistanceMeters, toDistanceMeters) ? 128 : 0
    for (let index = 0; index < mossPatchCount; index += 1) {
      const distanceMeters = fromDistanceMeters + (index + sample(index, 1)) / mossPatchCount * (toDistanceMeters - fromDistanceMeters)
      const frame = getRetainingWallFrame(points, distanceMeters)
      const lateralOffset = getRoadSurfaceWidthAtDistance(distanceMeters) / 2 + OBSERVED_DRAINAGE_CHANNEL.widthMeters + 0.25
      const faceOffset = lateralOffset - 0.22 - 0.008
      const faceNormalYaw = frame.heading + side * Math.PI / 2
      const roll = (sample(index, 2) - 0.5) * Math.PI
      const wallFacing = new Quaternion().setFromEuler(new Euler(0, faceNormalYaw, 0))
      const patchRoll = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll)
      wallFacing.multiply(patchRoll)
      const patch = fitWallMossPatch(wallHeight, 0.14 + sample(index, 4) * 0.20,
        (0.055 + sample(index, 5) * 0.075) * 0.72, roll, sample(index, 3) ** 2)
      const wallBottom = frame.point.y - 0.15
      const position: [number, number, number] = [
        frame.point.x + frame.normal.x * faceOffset * side,
        wallBottom + patch.center,
        frame.point.z + frame.normal.z * faceOffset * side,
      ]
      mossInstances.push({
        position,
        rotation: wallFacing,
        scale: [patch.width, patch.height, 1],
        color: new Color().setHSL(0.23 + sample(index, 6) * 0.05, 0.28 + sample(index, 7) * 0.16, 0.27 + sample(index, 8) * 0.09),
      })
    }

    return { mossInstances, vineMatrices }
  }, [points])

  useLayoutEffect(() => {
    const mesh = mossRef.current
    if (!mesh) return
    wallData.mossInstances.forEach(({ position, rotation, scale, color }, index) => {
      mesh.setMatrixAt(index, new Matrix4().compose(new Vector3(...position), rotation, new Vector3(...scale)))
      mesh.setColorAt(index, color)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [wallData])

  useLayoutEffect(() => {
    const mesh = vineRef.current
    if (!mesh) return
    wallData.vineMatrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [wallData])

  useEffect(() => () => {
    mossGeometry.dispose()
    vineGeometry.dispose()
    vineMaterial.dispose()
    wallTexture.dispose()
    mossTexture.dispose()
    mossMaterial.dispose()
    wallMeshes.forEach(({ blocks, backing }) => { blocks.dispose(); backing.dispose() })
    wallMaterial.dispose()
    wallCoreMaterial.dispose()
  }, [mossGeometry, mossMaterial, mossTexture, vineGeometry, vineMaterial, wallTexture, wallMeshes, wallMaterial, wallCoreMaterial])

  return (
    <group>
      {wallMeshes.map(({ blocks, backing }, index) => (
        <group key={index}>
          <mesh geometry={backing} material={wallCoreMaterial} receiveShadow />
          <mesh geometry={blocks} material={wallMaterial} receiveShadow />
        </group>
      ))}
      <instancedMesh ref={mossRef} args={[mossGeometry, mossMaterial, wallData.mossInstances.length]} />
      <instancedMesh ref={vineRef} args={[vineGeometry, vineMaterial, wallData.vineMatrices.length]} receiveShadow />
      <RigidBody type="fixed" colliders={false}>
        {wallColliders.map((box, index) => (
          <CuboidCollider
            key={`retaining-wall-collider-${index}`}
            args={box.halfExtents}
            position={box.position}
            rotation={[0, box.yaw, 0]}
          />
        ))}
      </RigidBody>
    </group>
  )
}

const HillsideStoneWall = ({ points }: { points: readonly RoadPoint[] }) => {
  const parts = useMemo(() => createHillsideWallParts(points), [points])
  const texture = useMemo(createStoneWallTexture, [])
  const backing = useMemo(() => createHillsideWallBacking(points), [points])
  const blocks = useMemo(() => parts.blocks.map((block): BoxInstance => ({
    position: block.position, yaw: block.yaw, scale: block.scale,
    color: new Color().setRGB(block.shade, block.shade, block.shade),
  })), [parts])
  useEffect(() => () => { texture.dispose(); backing.dispose() }, [texture, backing])
  return (
    <group>
      <mesh geometry={backing} receiveShadow>
        <meshStandardMaterial color="#655f53" roughness={1} side={DoubleSide} />
      </mesh>
      <InstancedBoxes instances={blocks} dimensions={[0.44, 0.4, 2]} color="#ffffff" roughness={0.98} map={texture} createGeometry={createStoneBlockGeometry} />
      <RigidBody type="fixed" colliders={false}>
        {parts.colliders.map((box, index) => (
          <CuboidCollider key={index} args={box.halfExtents} position={box.position} rotation={[0, box.yaw, 0]} />
        ))}
      </RigidBody>
    </group>
  )
}

const UtilityPoles = ({ points }: { points: readonly RoadPoint[] }) => {
  const poleTexture = useMemo(createUtilityPoleTexture, [])
  const layout = useMemo(() => createWindowedUtilityLayout(points), [points])
  const wireGeometry = useMemo(() => createUtilityWireGeometry(layout.spans), [layout])
  const wireCells = useMemo(() => partitionIndexedGeometry(wireGeometry), [wireGeometry])
  const wireMaterial = useMemo(() => new MeshStandardMaterial({ color: '#303735', roughness: 0.85 }), [])
  const parts = useMemo(() => {
    const poles: BoxInstance[] = [], arms: BoxInstance[] = [], insulators: BoxInstance[] = []
    for (const pole of layout.poles) {
      const [x, y, z] = pole.base
      poles.push({ position: [x, y + pole.height / 2, z], scale: [1, pole.height / UTILITY_POLE_HEIGHT, 1] })
      arms.push({ position: [x, y + pole.height - 0.5, z], yaw: pole.heading })
      for (const top of [pole.leftTop, pole.rightTop]) {
        insulators.push({ position: [top[0], y + pole.height - 0.26, top[2]] })
      }
    }
    return { poles, arms, insulators }
  }, [layout])
  useEffect(() => () => {
    wireCells.forEach(({ geometry }) => geometry.dispose())
    wireGeometry.dispose()
    wireMaterial.dispose()
    poleTexture.dispose()
  }, [wireCells, wireGeometry, wireMaterial, poleTexture])
  return (
    <group>
      <InstancedBoxes instances={parts.poles} dimensions={[0.2, UTILITY_POLE_HEIGHT, 0.2]}
        color="#ffffff" roughness={0.94} map={poleTexture} createGeometry={createUtilityPoleGeometry} />
      <InstancedBoxes instances={parts.arms} dimensions={[1.65, 0.12, 0.12]} color="#777b76"
        roughness={0.76} metalness={0.45} createGeometry={createUtilityCrossarmGeometry} />
      <InstancedBoxes instances={parts.insulators} dimensions={[0.17, 0.32, 0.17]} color="#b5a588"
        roughness={0.38} metalness={0.06} createGeometry={createUtilityInsulatorGeometry} />
      {wireCells.map(({ key, geometry }) => <mesh key={key} geometry={geometry} material={wireMaterial} dispose={null} />)}
    </group>
  )
}

const createWindowedUtilityLayout = (windowPoints: readonly RoadPoint[]) => {
  const routeIndex = getRouteSegmentIndex(ROAD_RENDER_POINTS)
  const first = windowPoints[0]?.distanceMeters ?? 0
  const last = windowPoints[windowPoints.length - 1]?.distanceMeters ?? first
  return createUtilityLayout(ROAD_RENDER_POINTS,
    (x, z) => getTerrainHeight(x, z, ROAD_RENDER_POINTS, routeIndex).height, [first, last])
}

const createEmptyRoadSurfaceGeometry = () => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([], 3))
  geometry.setAttribute('uv', new Float32BufferAttribute([], 2))
  geometry.setAttribute('color', new Float32BufferAttribute([], 3))
  geometry.setIndex([])
  return geometry
}

const compileSceneShadersWithoutBlocking = (renderer: WebGLRenderer, scene: Scene, camera: Camera,
  root: Group, onReady: () => void) => {
  let active = true, timer: number | null = null
  const startedAt = performance.now()
  const maxWaitMs = 5000
  const wasVisible = root.visible
  try {
    root.visible = true
    renderer.compile(scene, camera)
  } catch (error) {
    console.error('シェーダーの非同期準備に失敗しました', error)
    root.visible = wasVisible
    onReady()
    return () => { active = false }
  }
  root.visible = wasVisible
  const waitForPrograms = () => {
    if (!active) return
    const programs = renderer.info.programs as unknown as Array<{ isReady?: () => boolean }> | null
    let pendingProgramCount = 0
    try {
      pendingProgramCount = programs?.filter(program => {
        try { return Boolean(program.isReady && !program.isReady()) }
        catch { return true }
      }).length ?? 0
    } catch {
      pendingProgramCount = programs?.length ?? 0
    }
    if (pendingProgramCount === 0) {
      onReady()
      return
    }
    if (performance.now() - startedAt >= maxWaitMs) {
      console.warn('シェーダー準備が制限時間を超えたため、ワールド表示を続行します', {
        pendingProgramCount, programCount: programs?.length ?? 0, waitedMs: Math.round(performance.now() - startedAt),
      })
      onReady()
      return
    }
    timer = window.setTimeout(waitForPrograms, 10)
  }
  waitForPrograms()
  return () => {
    active = false
    if (timer !== null) window.clearTimeout(timer)
  }
}

const Road = ({ points, parking, terrainPatch, normalTexture, whitePaint, mobile, stage, streamedGeometry, onStreamingTask }: { points: readonly RoadPoint[]; parking: ReturnType<typeof createSummitParkingSurface>; terrainPatch: CollisionMesh; normalTexture: CanvasTexture; whitePaint: CanvasTexture; mobile: boolean; stage: number; streamedGeometry?: PreparedTerrainScene['streamedGeometry']; onStreamingTask?: (task: string, error?: unknown) => void }) => {
  const samples = useMemo(() => getRoadMeshSampleIndices(points), [points])
  const renderGeometry = useMemo(() => streamedGeometry?.roadGeometry ?? createRoadGeometry(points, samples), [points, samples, streamedGeometry])
  const junctionGeometry = useMemo(() => routeWindowOverlapsRange(points, JUNCTION_GAP.from - 40, JUNCTION_GAP.to + 40)
    ? createJunctionGeometry(points, getRouteSegmentIndex(points)) : createEmptyRoadSurfaceGeometry(), [points])
  const junctionCollider = useMemo(() => [junctionGeometry.getAttribute('position').array, junctionGeometry.getIndex()!.array] as [ArrayLike<number>, ArrayLike<number>], [junctionGeometry])
  const intersectionGeometry = useMemo(() => routeWindowOverlapsRange(points, PLATEAU_INTERSECTION_GAP.from - 40, PLATEAU_INTERSECTION_GAP.to + 40)
    ? createJunctionGeometry(points, getRouteSegmentIndex(points), PLATEAU_INTERSECTION_RINGS, getIntersectionSurfaceHeight, getIntersectionTriangleSpan)
    : createEmptyRoadSurfaceGeometry(), [points])
  const intersectionCells = useMemo(() => partitionIndexedGeometry(intersectionGeometry, 48), [intersectionGeometry])
  const intersectionCollider = useMemo(() => [intersectionGeometry.getAttribute('position').array, intersectionGeometry.getIndex()!.array] as [ArrayLike<number>, ArrayLike<number>], [intersectionGeometry])
  const upperGeometry = useMemo(() => {
    const index = getRouteSegmentIndex(points)
    return routeWindowOverlapsRange(points, UPPER_JUNCTION_GAP.from - 40, UPPER_JUNCTION_GAP.to + 40)
      ? createJunctionGeometry(points, index, UPPER_JUNCTION_RINGS, getUpperJunctionSurfaceHeight, UPPER_JUNCTION_TRIANGLE_SPAN_METERS, true)
      : createEmptyRoadSurfaceGeometry()
  }, [points])
  const upperCells = useMemo(() => partitionIndexedGeometry(upperGeometry, 48), [upperGeometry])
  const upperCollider = useMemo(() => [upperGeometry.getAttribute('position').array, upperGeometry.getIndex()!.array] as [ArrayLike<number>, ArrayLike<number>], [upperGeometry])
  useEffect(() => () => {
    junctionGeometry.dispose()
    intersectionCells.forEach(({ geometry }) => geometry.dispose())
    intersectionGeometry.dispose()
    upperCells.forEach(({ geometry }) => geometry.dispose())
    upperGeometry.dispose()
  }, [junctionGeometry, intersectionGeometry, intersectionCells, upperGeometry, upperCells])
  const roadCells = useMemo(() => streamedGeometry?.roadCells ?? partitionIndexedGeometry(renderGeometry), [renderGeometry, streamedGeometry])
  const roadCollider = useMemo(() => streamedGeometry?.roadCollider ?? createRoadParkingCollision(renderGeometry, parking, terrainPatch), [renderGeometry, parking, terrainPatch, streamedGeometry])
  const roadTexture = useMemo(createRoadTexture, [])
  const roadRoughnessTexture = useMemo(createRoadRoughnessTexture, [])
  const roadMaterial = useMemo(() => new MeshStandardMaterial({ map: roadTexture, normalMap: normalTexture, roughnessMap: roadRoughnessTexture, vertexColors: true, color: '#ffffff', roughness: 0.95, metalness: 0.05 }), [roadTexture, normalTexture, roadRoughnessTexture])
  const orangePaint = useMemo(() => {
    const texture = createRoadPaintTexture(COLORS.roadCenterLine)
    // 道路UVの中央付近を塗装幅へ展開する。幅員差はクランプで吸収する。
    texture.repeat.x = 7.5 / ORANGE_CENTER_LINE_WIDTH_METERS
    texture.offset.x = 0.5 - 0.5 * texture.repeat.x
    texture.offset.y = 0.11
    return texture
  }, [])
  const orangeCenterLineMaterial = useMemo(() => new MeshStandardMaterial({ map: orangePaint, roughness: 0.84 }), [orangePaint])

  useEffect(() => () => {
    roadCells.forEach(({ geometry }) => geometry.dispose())
    renderGeometry.dispose()
    roadTexture.dispose()
    roadRoughnessTexture.dispose()
    roadMaterial.dispose()
    orangeCenterLineMaterial.dispose()
    orangePaint.dispose()
  }, [roadCells, renderGeometry, roadTexture, roadRoughnessTexture, roadMaterial, orangeCenterLineMaterial, orangePaint])

  return (
    <>
      <RigidBody type="fixed" colliders={false} friction={1} restitution={0}>
        <TrimeshCollider args={roadCollider} />
        {junctionGeometry.getIndex()!.count > 0 && <TrimeshCollider args={junctionCollider} />}
        {intersectionGeometry.getIndex()!.count > 0 && <TrimeshCollider args={intersectionCollider} />}
        {upperGeometry.getIndex()!.count > 0 && <TrimeshCollider args={upperCollider} />}
        <mesh geometry={junctionGeometry} material={roadMaterial} receiveShadow dispose={null} />
        {intersectionCells.map(({ key, geometry }) => <mesh key={key} geometry={geometry} material={roadMaterial} receiveShadow dispose={null} />)}
        {upperCells.map(({ key, geometry }) => <mesh key={key} geometry={geometry} material={roadMaterial} receiveShadow dispose={null} />)}
        {roadCells.map(({ key, geometry }) => <mesh key={key} name="road" geometry={geometry}
          material={[roadMaterial, orangeCenterLineMaterial]} receiveShadow castShadow dispose={null} />)}
      </RigidBody>
      {stage >= 2 && <RoadRepairSurface key={renderGeometry.uuid} roadGeometry={renderGeometry}
        normalTexture={normalTexture} roadTexture={roadTexture} roadRoughnessTexture={roadRoughnessTexture}
        onPrepared={onStreamingTask ? error => onStreamingTask('road-repair', error) : undefined} />}
      {stage >= 3 && <RoadMarkingLayers points={points} samples={samples} paint={whitePaint} />}
      {stage >= 4 && <ObservedRoadSurfaceDetails points={points} roadGeometry={renderGeometry} />}
      {stage >= 5 && <RoadsideDetails points={points} mobile={mobile} />}
    </>
  )
}

const RoadRepairSurface = ({ roadGeometry, normalTexture, roadTexture, roadRoughnessTexture, onPrepared }: {
  roadGeometry: BufferGeometry; normalTexture: CanvasTexture; roadTexture: CanvasTexture; roadRoughnessTexture: CanvasTexture
  onPrepared?: (error?: unknown) => void
}) => {
  const material = useMemo(() => createRoadRepairMaterial(roadTexture, normalTexture, roadRoughnessTexture),
    [roadTexture, normalTexture, roadRoughnessTexture])
  const [repairGeometry, setRepairGeometry] = useState<BufferGeometry | null>(null)
  const [repairError, setRepairError] = useState<Error | null>(null)
  const reportedGeometry = useRef<BufferGeometry | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void createRoadRepairGeometryInSlices(roadGeometry, { maxSliceMs: 2, signal: controller.signal })
      .then(geometry => {
        if (controller.signal.aborted) geometry.dispose()
        else setRepairGeometry(geometry)
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          const failure = error instanceof Error ? error : new Error(String(error))
          onPrepared?.(failure)
          setRepairError(failure)
        }
      })
    return () => controller.abort()
  }, [roadGeometry])
  useEffect(() => {
    if (!repairGeometry || reportedGeometry.current === roadGeometry) return
    reportedGeometry.current = roadGeometry
    onPrepared?.()
  }, [onPrepared, repairGeometry, roadGeometry])
  useEffect(() => () => repairGeometry?.dispose(), [repairGeometry])
  useEffect(() => () => material.dispose(), [material])
  if (repairError) throw repairError
  return repairGeometry
    ? <mesh geometry={repairGeometry} material={material} renderOrder={1} receiveShadow dispose={null} />
    : null
}

const RoadMarkingLayers = ({ points, samples, paint }: {
  points: readonly RoadPoint[]; samples: readonly number[]; paint: CanvasTexture
}) => <>
    <RoadMarkings points={points} samples={samples} paint={paint} />
    <CenterLineMarkings points={points} samples={samples} paint={paint} />
  </>

const ObservedRoadSurfaceDetails = ({ points, roadGeometry }: {
  points: readonly RoadPoint[]; roadGeometry: BufferGeometry
}) => <>
    {OBSERVED_PAVEMENT_NUMBER_MARKINGS.filter(marking => routeWindowContainsDistance(points, marking.distanceMeters, marking.lengthMeters + 2))
      .map(marking => <ObservedPavementNumber key={marking.distanceMeters} road={roadGeometry} marking={marking} />)}
    <ObservedPavementDiagonalStripes points={points} />
    <ObservedPavementChevrons points={points} />
    <AerialRoadChevrons points={points} />
    <AerialCurveMarkings points={points} />
    {AERIAL_LETTERING_SECTIONS.filter(section => routeWindowContainsRange(points, section.start - 1,
      section.start + section.width * section.step + 1, 5)).map(section =>
      <AerialRoadLettering key={section.start} points={points} section={section} />)}
    {routeWindowContainsRange(points, 3590, 3685, 5) && <AerialRoadMedian points={points} />}
    {routeWindowContainsRange(points, 6550, 6610, 5) && <SummitApproachMarkings points={points} />}
    {routeWindowContainsRange(points, 6590, 6710, 5) && <ObservedParkwayCrosswalk points={points} />}
    <ObservedPavementDirectionArrows points={points} />
    {routeWindowOverlapsRange(points, 1180, 1220) && <ObservedTheatronJunctionOutlines points={points} />}
    {routeWindowContainsRange(points, 6630, 6660, 5) && <ObservedJunctionChannelizing points={points} />}
    {routeWindowContainsRange(points, 6640, 6670, 5) && <ObservedJunctionLandscapedIsland points={points} />}
    {routeWindowContainsRange(points, 6620, 6680, 5) && <ObservedJunctionPedestrianDetails points={points} />}
  </>

const RoadsideDetails = ({ points, mobile }: { points: readonly RoadPoint[]; mobile: boolean }) => <>
  <Guardrails points={points} mobile={mobile} />
  {routeWindowOverlapsRange(points, 4575, 4620) && <ObservedRailDelineators points={points} />}
  {RETAINING_WALLS.some(wall => routeWindowOverlapsRange(points, wall.fromDistanceMeters, wall.toDistanceMeters))
    && <RetainingWall points={points} />}
  {routeWindowOverlapsRange(points, HILLSIDE_WALL.fromMeters, HILLSIDE_WALL.toMeters)
    && <HillsideStoneWall points={points} />}
  <RoadsideMarkers points={points} />
</>

const makeSummitHotelSignTexture = () => {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 320
  const context = canvas.getContext('2d')
  if (!context) return null

  context.fillStyle = '#243c34'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#d2bf7d'
  context.lineWidth = 10
  context.strokeRect(10, 10, canvas.width - 20, canvas.height - 20)
  context.fillStyle = '#f6f2df'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = 'bold 88px sans-serif'
  context.fillText('日本平ホテル', canvas.width / 2, 132)
  context.font = '34px sans-serif'
  context.fillText('NIHONDAIRA HOTEL', canvas.width / 2, 232)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

const DigitalTower = ({ points }: { points: readonly RoadPoint[] }) => {
  const site = useMemo(() => {
    const index = getRouteSegmentIndex(points)
    const ground = (x: number, z: number) => getTerrainHeight(x, z, points, index).height
    const baseHeight = getDigitalTowerBaseHeight(ground)
    return { baseHeight, groundGeometry: createDigitalTowerGround(baseHeight, ground) }
  }, [points])
  const towerGeometry = useMemo(createDigitalTowerGeometry, [])
  const towerMaterial = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.18 }), [])
  const groundMaterial = useMemo(() => new MeshStandardMaterial({ color: '#8b8d80', roughness: 1 }), [])
  useEffect(() => () => {
    site.groundGeometry.dispose()
    towerGeometry.dispose()
    towerMaterial.dispose()
    groundMaterial.dispose()
  }, [site, towerGeometry, towerMaterial, groundMaterial])

  return (
    <group position={[DIGITAL_TOWER_POSITION.x, site.baseHeight, DIGITAL_TOWER_POSITION.z]}>
      <RigidBody type="fixed" colliders="trimesh" friction={1} restitution={0}>
        <mesh geometry={site.groundGeometry} material={groundMaterial} receiveShadow />
      </RigidBody>
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[3.4, 12.5]} position={[0, 3.4, 0]} />
      </RigidBody>
      <mesh geometry={towerGeometry} material={towerMaterial} castShadow receiveShadow />
    </group>
  )
}

const SummitParking = ({ parking, normalTexture, whitePaint }: { parking: ReturnType<typeof createSummitParkingSurface>; normalTexture: CanvasTexture; whitePaint: CanvasTexture }) => {
  const { layout } = parking
  const asphaltTexture = useMemo(createRoadTexture, [])
  const signTexture = useMemo(makeSummitHotelSignTexture, [])
  const surfaceMaterial = useMemo(() => new MeshStandardMaterial({ map: asphaltTexture, normalMap: normalTexture, color: '#ffffff', roughness: 0.98 }), [asphaltTexture, normalTexture])
  const paintMaterial = useMemo(() => new MeshStandardMaterial({ map: whitePaint, roughness: 0.88, side: DoubleSide }), [whitePaint])
  useEffect(() => () => {
    asphaltTexture.dispose()
    signTexture?.dispose()
    surfaceMaterial.dispose()
  }, [asphaltTexture, parking, signTexture, surfaceMaterial])
  useEffect(() => () => paintMaterial.dispose(), [paintMaterial])

  const signX = 10.3
  const signZ = -17.8

  return (
    <group position={[layout.centerX, layout.centerY, layout.centerZ]} rotation={[0, layout.heading, 0]}>
      <mesh geometry={parking.surface} material={surfaceMaterial} receiveShadow />
      <mesh geometry={parking.markings} material={paintMaterial} receiveShadow />
      <group position={[signX, parking.heightAt(signX, signZ), signZ]}>
        {[-1, 1].map((side) => (
          <mesh key={`summit-hotel-sign-post-${side}`} position={[side * 1.55, 1.025, 0]} castShadow>
            <boxGeometry args={[0.12, 2.55, 0.12]} />
            <meshStandardMaterial color="#4e5652" roughness={0.86} />
          </mesh>
        ))}
        <mesh position={[0, 2.65, 0]} castShadow>
          <boxGeometry args={[3.7, 1.12, 0.14]} />
          <meshStandardMaterial color="#243c34" roughness={0.82} />
        </mesh>
        {signTexture && (
          <mesh position={[0, 2.65, -0.071]}>
            <planeGeometry args={[3.5, 0.96]} />
            <meshBasicMaterial map={signTexture} side={DoubleSide} toneMapped={false} />
          </mesh>
        )}
      </group>
    </group>
  )
}

const RoadsideParking = ({ points, normalTexture }: { points: readonly RoadPoint[]; normalTexture: CanvasTexture }) => {
  const geometry = useMemo(() => createRoadsideParkingGeometry(points, getRouteSegmentIndex(points)), [points])
  const access = useMemo(() => createRoadsideParkingAccessGeometry(points, getRouteSegmentIndex(points)), [points])
  const markings = useMemo(() => createRoadsideParkingMarkings(geometry), [geometry])
  const paint = useMemo(() => createRoadPaintTexture(COLORS.roadLine), [])
  const paintMaterial = useMemo(() => new MeshStandardMaterial({ map: paint, roughness: 0.88 }), [paint])
  const texture = useMemo(createRoadTexture, [])
  const material = useMemo(() => new MeshStandardMaterial({ map: texture, normalMap: normalTexture, roughness: 0.98 }), [texture, normalTexture])
  useEffect(() => () => {
    geometry.dispose(); access.dispose(); markings.dispose(); texture.dispose(); material.dispose(); paint.dispose(); paintMaterial.dispose()
  }, [geometry, access, markings, texture, material, paint, paintMaterial])
  return (
    <>
    <RigidBody type="fixed" colliders="trimesh" friction={1} restitution={0}>
      <mesh geometry={geometry} material={material} receiveShadow />
      <mesh geometry={access} material={material} receiveShadow />
    </RigidBody>
    <mesh geometry={markings} material={paintMaterial} receiveShadow dispose={null} />
    </>
  )
}

const RoadsidePullout = ({ points, normalTexture }: { points: readonly RoadPoint[]; normalTexture: CanvasTexture }) => {
  const geometry = useMemo(() => createRoadsidePulloutGeometry(points, getRouteSegmentIndex(points)), [points])
  const verge = useMemo(() => createRoadVergeGeometry(points, getRouteSegmentIndex(points)), [points])
  const texture = useMemo(createRoadTexture, [])
  const material = useMemo(() => new MeshStandardMaterial({
    map: texture, normalMap: normalTexture, color: '#f3f3ef', roughness: 1,
  }), [texture, normalTexture])
  useEffect(() => () => { geometry.dispose(); verge.dispose(); texture.dispose(); material.dispose() }, [geometry, verge, texture, material])
  return (
    <RigidBody type="fixed" colliders="trimesh" friction={1} restitution={0}>
      <mesh geometry={geometry} material={material} receiveShadow />
      <mesh geometry={verge} material={material} receiveShadow />
    </RigidBody>
  )
}

const makeSignTexture = (lines: readonly string[]) => {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) return null

  context.fillStyle = '#f4f0e7'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#bd4b3f'
  context.lineWidth = 12
  context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16)
  context.fillStyle = '#1f2c38'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = 'bold 62px sans-serif'
  context.fillText(lines[0], canvas.width / 2, 86)
  context.font = 'bold 42px sans-serif'
  context.fillText(lines[1], canvas.width / 2, 174)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const KilometerPosts = ({ points }: { points: readonly RoadPoint[] }) => {
  const boxesRef = useRef<InstancedMesh>(null)
  const index = useMemo(() => getRouteSegmentIndex(points), [points])
  const posts = useMemo(() => createDistancePostPlacements(points, (x, z) =>
    getTerrainPlacementHeight(x, z, points, index, getTerrainHeight(x, z, points, index))), [points, index])
  const atlas = useMemo(() => createDistancePostAtlas(posts), [posts])
  const labels = useMemo(() => createDistancePostLabelGeometry(posts), [posts])
  const matrices = useMemo(() => posts.flatMap((post) => {
    const rotation = new Quaternion().setFromEuler(new Euler(0, post.yaw, 0))
    const box = (y: number, scale: Vector3) => new Matrix4().compose(
      new Vector3(post.x, post.y + y, post.z), rotation, scale)
    return [...(post.mounted ? [] : [box(0.475, new Vector3(0.1, 1.25, 0.1))]),
      box(1.18, new Vector3(0.9, 0.46, 0.1))]
  }), [posts])
  useLayoutEffect(() => {
    const mesh = boxesRef.current
    if (!mesh) return
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [matrices])
  useEffect(() => () => { atlas.dispose(); labels.dispose() }, [atlas, labels])
  return (
    <group>
      <instancedMesh ref={boxesRef} args={[undefined, undefined, matrices.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={COLORS.roadsideMarker} roughness={0.85} />
      </instancedMesh>
      <mesh geometry={labels}>
        <meshBasicMaterial map={atlas} />
      </mesh>
    </group>
  )
}

const TUNNEL_WALL_COLLIDER_SPACING_METERS = 2
const TUNNEL_WALL_COLLIDER_HALF_THICKNESS_METERS = 0.08
const TUNNEL_WALL_COLLIDER_HALF_HEIGHT_METERS = 2.05
const TUNNEL_WALL_COLLIDER_CENTER_OFFSET_METERS = 4.8 + TUNNEL_WALL_COLLIDER_HALF_THICKNESS_METERS

const createTunnelWallColliders = (points: readonly RoadPoint[]) => {
  const wallColliders: Array<{
    key: string
    args: [number, number, number]
    position: [number, number, number]
    rotation: [number, number, number]
  }> = []

  for (let startDistanceMeters = TUNNEL.fromMeters; startDistanceMeters < TUNNEL.toMeters; startDistanceMeters += TUNNEL_WALL_COLLIDER_SPACING_METERS) {
    const endDistanceMeters = Math.min(startDistanceMeters + TUNNEL_WALL_COLLIDER_SPACING_METERS, TUNNEL.toMeters)
    const centerDistanceMeters = (startDistanceMeters + endDistanceMeters) / 2
    const frame = getRouteFrame(points, centerDistanceMeters)
    const halfLengthMeters = (endDistanceMeters - startDistanceMeters) / 2 + 0.04

    for (const side of [-1, 1]) {
      const lateralOffsetMeters = side * TUNNEL_WALL_COLLIDER_CENTER_OFFSET_METERS
      wallColliders.push({
        key: `tunnel-wall-${side}-${startDistanceMeters.toFixed(3)}`,
        args: [
          TUNNEL_WALL_COLLIDER_HALF_THICKNESS_METERS,
          TUNNEL_WALL_COLLIDER_HALF_HEIGHT_METERS,
          halfLengthMeters,
        ],
        position: [
          frame.point.x + frame.normal.x * lateralOffsetMeters,
          frame.point.y + TUNNEL_WALL_COLLIDER_HALF_HEIGHT_METERS,
          frame.point.z + frame.normal.z * lateralOffsetMeters,
        ],
        rotation: [0, frame.heading, 0],
      })
    }
  }

  return wallColliders
}

const Tunnel = ({ points }: { points: readonly RoadPoint[] }) => {
  const geometry = useMemo(() => createTunnelLiningGeometry(distance => getRouteFrame(points, distance), TUNNEL.fromMeters, TUNNEL.toMeters), [points])
  const wallColliders = useMemo(() => createTunnelWallColliders(points), [points])
  const cover = useMemo(() => {
    const index = getRouteSegmentIndex(points)
    const data = createTunnelCoverData(distance => getRouteFrame(points, distance),
      (x, z) => getTerrainHeight(x, z, points, index).height,
      (x, z) => getShizuokaRoadsideGroundHeight(x, z) ?? getShizuokaGroundHeight(x, z))
    const walkway = createTunnelWalkwayData(distance => getRouteFrame(points, distance))
    const makeGeometry = (mesh: typeof data.roof) => {
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new Float32BufferAttribute(mesh.positions, 3))
      geometry.setAttribute('uv', new Float32BufferAttribute(mesh.uvs, 2))
      geometry.setIndex(mesh.indices)
      geometry.computeVertexNormals()
      return geometry
    }
    const roof = makeGeometry(data.roof), portals = makeGeometry(data.portals), walkwayGeometry = makeGeometry(walkway)
    const normals = roof.getAttribute('normal'), positions = roof.getAttribute('position')
    const colors: number[] = []
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i), z = positions.getZ(i)
      const tint = getTerrainTint(x, z), land = getLandUseTint(x, z), vegetation = getVegetationGroundTint(x, z)
      const slope = getTerrainSlopeTint(x, z, normals.getY(i))
      colors.push(...tint.map((value, channel) => value * land[channel] * vegetation[channel] * slope[channel]))
    }
    roof.setAttribute('color', new Float32BufferAttribute(colors, 3))
    const colliders = [data.roof, data.portals, walkway].map(mesh =>
      [new Float32Array(mesh.positions), new Uint32Array(mesh.indices)] as [Float32Array, Uint32Array])
    return { roof, portals, walkway: walkwayGeometry, colliders }
  }, [points])
  const earthTexture = useMemo(createTerrainTexture, [])
  const earthMaterial = useMemo(() => new MeshStandardMaterial({
    map: earthTexture, vertexColors: true, roughness: 1, side: DoubleSide,
  }), [earthTexture])
  const texture = useMemo(() => {
    const map = new DataTexture(createTunnelLiningPixels(), 512, 256, RGBAFormat)
    map.colorSpace = SRGBColorSpace
    map.wrapS = map.wrapT = RepeatWrapping
    map.magFilter = LinearFilter
    map.minFilter = LinearMipMapLinearFilter
    map.generateMipmaps = true
    map.anisotropy = 4
    map.needsUpdate = true
    return map
  }, [])
  const fixtures = useMemo(() => getTunnelLightStations(TUNNEL.fromMeters, TUNNEL.toMeters).map(station => {
    const frame = getRouteFrame(points, station.distance)
    const position = new Vector3(frame.point.x + frame.normal.x * station.lateral,
      frame.point.y + station.height, frame.point.z + frame.normal.z * station.lateral)
    return { position, heading: frame.heading }
  }), [points])
  const housing = useRef<InstancedMesh>(null), panels = useRef<InstancedMesh>(null)
  const lightGroup = useRef<Group>(null), lights = useRef<Array<PointLight | null>>([])
  const cameraPosition = useMemo(() => new Vector3(), [])
  const center = useMemo(() => fixtures[Math.floor(fixtures.length / 2)].position, [fixtures])
  useLayoutEffect(() => {
    if (!housing.current || !panels.current) return
    const matrix = new Matrix4(), rotation = new Quaternion(), scale = new Vector3(1, 1, 1)
    const position = new Vector3(), axis = new Vector3(0, 1, 0)
    fixtures.forEach((fixture, index) => {
      rotation.setFromAxisAngle(axis, fixture.heading)
      matrix.compose(fixture.position, rotation, scale)
      housing.current!.setMatrixAt(index, matrix)
      position.copy(fixture.position).y -= 0.085
      matrix.compose(position, rotation, scale)
      panels.current!.setMatrixAt(index, matrix)
    })
    housing.current.instanceMatrix.needsUpdate = true
    panels.current.instanceMatrix.needsUpdate = true
    housing.current.computeBoundingSphere()
    panels.current.computeBoundingSphere()
  }, [fixtures])
  useFrame(({ camera }) => {
    if (!lightGroup.current) return
    camera.getWorldPosition(cameraPosition)
    lightGroup.current.worldToLocal(cameraPosition)
    const active = cameraPosition.distanceToSquared(center) < 110 ** 2
    lightGroup.current.visible = active
    if (!active) return
    const nearest = fixtures.map(fixture => ({ fixture, distance: fixture.position.distanceToSquared(cameraPosition) }))
      .sort((a, b) => a.distance - b.distance)
    lights.current.forEach((light, index) => {
      if (light && nearest[index]) {
        light.position.copy(nearest[index].fixture.position)
        light.position.y -= 0.18
      }
    })
  })
  useEffect(() => () => {
    geometry.dispose(); texture.dispose(); cover.roof.dispose(); cover.portals.dispose(); cover.walkway.dispose()
    earthMaterial.dispose(); earthTexture.dispose()
  }, [geometry, texture, cover, earthMaterial, earthTexture])

  return (
    <>
      <RigidBody type="fixed" colliders={false} friction={0.85} restitution={0}>
        {cover.colliders.map((args, index) => <TrimeshCollider key={index} args={args} />)}
        {wallColliders.map(({ key, args, position, rotation }) => (
          <CuboidCollider key={key} args={args} position={position} rotation={rotation} />
        ))}
      </RigidBody>
      <mesh geometry={geometry} receiveShadow castShadow>
        <meshStandardMaterial map={texture} roughness={0.94} side={DoubleSide} />
      </mesh>
      <mesh geometry={cover.roof} material={earthMaterial} receiveShadow castShadow dispose={null} />
      <mesh geometry={cover.portals} receiveShadow castShadow dispose={null}>
        <meshStandardMaterial map={texture} roughness={0.94} side={DoubleSide} />
      </mesh>
      <mesh geometry={cover.walkway} receiveShadow dispose={null}>
        <meshStandardMaterial map={texture} roughness={0.95} side={DoubleSide} />
      </mesh>
      <instancedMesh ref={housing} args={[undefined, undefined, fixtures.length]}>
        <boxGeometry args={[0.36, 0.14, 1.1]} />
        <meshStandardMaterial color="#555952" roughness={0.72} metalness={0.25} />
      </instancedMesh>
      <instancedMesh ref={panels} args={[undefined, undefined, fixtures.length]}>
        <boxGeometry args={[0.27, 0.03, 0.91]} />
        <meshBasicMaterial color="#fff1d9" toneMapped={false} />
      </instancedMesh>
      <group ref={lightGroup} visible={false}>
        {[0, 1, 2].map(index => <pointLight key={index} ref={light => { lights.current[index] = light }}
          color="#fff1d9" intensity={72} distance={16} decay={2} />)}
      </group>
    </>
  )
}

const HistoricTollMarker = ({ site, points, index }: {
  site: typeof HISTORIC_TOLL_SITES[number]
  points: readonly RoadPoint[]
  index: ReturnType<typeof getRouteSegmentIndex>
}) => {
  const placement = useMemo(() => getHistoricTollMarkerPlacement(points, index, site.distanceMeters),
    [points, index, site.distanceMeters])
  const texture = useMemo(
    () => makeSignTexture(['旧料金所跡', site.status === 'approximate' ? '位置は推定' : '動物園側・入口']),
    [site.status],
  )
  useEffect(() => () => texture?.dispose(), [texture])
  const { boardWidth, boardHeight, boardDepth, boardCenterHeight, embedMeters } = HISTORIC_TOLL_MARKER
  const postTop = boardCenterHeight + boardHeight / 2

  return (
    <group position={placement.position} rotation={[0, placement.yaw, 0]}>
      <mesh position={[0, (postTop - embedMeters) / 2, 0]} castShadow>
        <boxGeometry args={[0.13, postTop + embedMeters, 0.13]} />
        <meshStandardMaterial color={COLORS.guardrailShadow} roughness={0.9} />
      </mesh>
      <mesh position={[0, boardCenterHeight, 0]} castShadow>
        <boxGeometry args={[boardWidth, boardHeight, boardDepth]} />
        <meshStandardMaterial color={COLORS.historicToll} roughness={0.9} />
      </mesh>
      {texture && [-1, 1].map(face => (
        <mesh key={face} position={[0, boardCenterHeight, face * (boardDepth / 2 + 0.006)]}
          rotation={[0, face < 0 ? Math.PI : 0, 0]}>
          <planeGeometry args={[boardWidth * 0.9, boardHeight * 0.8]} />
          <meshBasicMaterial map={texture} />
        </mesh>
      ))}
    </group>
  )
}

const HistoricTollMarkers = ({ points }: { points: readonly RoadPoint[] }) => {
  const index = useMemo(() => getRouteSegmentIndex(points), [points])
  return <group>
    {HISTORIC_TOLL_SITES.filter(site => routeWindowContainsDistance(points, site.distanceMeters, 16))
      .map(site => <HistoricTollMarker key={site.id} site={site} points={points} index={index} />)}
  </group>
}

// OSMの建物外形を地形へ接地させ、壁と屋上に衝突を付ける。
const MappedBuildings = ({ points, terrain, mobile, onPrepared }: {
  points: readonly RoadPoint[]; terrain: TerrainGeometryResult; mobile: boolean; onPrepared?: (error?: unknown) => void
}) => {
  const [built, setBuilt] = useState<{ points: readonly RoadPoint[]; terrain: TerrainGeometryResult;
    geometry: ReturnType<typeof createMappedBuildingGeometry>; bodyCells: ReturnType<typeof partitionIndexedGeometry>;
    glassCells: ReturnType<typeof partitionIndexedGeometry> } | null>(null)
  const [failure, setFailure] = useState<{ points: readonly RoadPoint[]; terrain: TerrainGeometryResult; error: Error } | null>(null)
  const reportedGeometry = useRef<ReturnType<typeof createMappedBuildingGeometry> | null>(null)
  const onPreparedRef = useRef(onPrepared)
  onPreparedRef.current = onPrepared
  const bounds = useMemo<MappedBuildingBounds>(() => {
    const grid = getTerrainPlacementGrid(points)
    return { minX: grid.minX, maxX: grid.minX + grid.cellsX * grid.stepX,
      minZ: grid.minZ, maxZ: grid.minZ + grid.cellsZ * grid.stepZ }
  }, [points])
  useEffect(() => {
    const controller = new AbortController()
    void createMappedBuildingGeometryInSlices(points, getRouteSegmentIndex(points),
      [terrain.terrain, ...(terrain.distant ? [terrain.distant] : []), terrain.drainage], bounds,
      { maxSliceMs: 2, signal: controller.signal }).then(geometry => {
      if (controller.signal.aborted) {
        geometry.body.dispose(); geometry.glass.dispose()
        return
      }
      return Promise.all([
        partitionIndexedGeometryInSlices(geometry.body, RENDER_CELL_SIZE_METERS, { maxSliceMs: 2, signal: controller.signal }),
        partitionIndexedGeometryInSlices(geometry.glass, RENDER_CELL_SIZE_METERS, { maxSliceMs: 2, signal: controller.signal }),
      ]).then(([bodyCells, glassCells]) => {
        if (controller.signal.aborted) {
          bodyCells.forEach(({ geometry: cell }) => cell.dispose())
          glassCells.forEach(({ geometry: cell }) => cell.dispose())
          geometry.body.dispose(); geometry.glass.dispose()
          return
        }
        setBuilt({ points, terrain, geometry, bodyCells, glassCells })
      }).catch(error => {
        geometry.body.dispose(); geometry.glass.dispose()
        throw error
      })
    }).catch(error => {
      if (!controller.signal.aborted) {
        const buildError = error instanceof Error ? error : new Error(String(error))
        onPreparedRef.current?.(buildError)
        setFailure({ points, terrain, error: buildError })
      }
    })
    return () => controller.abort()
  }, [points, terrain, bounds])
  const buildError = failure?.points === points && failure.terrain === terrain ? failure.error : null
  if (buildError) throw buildError
  const geometry = built?.points === points && built.terrain === terrain ? built.geometry : null
  const compactCells = (cells: ReturnType<typeof partitionIndexedGeometry>) => cells.map(cell => {
    if (!mobile) return cell
    const compact = compactGeometry(cell.geometry)
    if (compact !== cell.geometry) cell.geometry.dispose()
    return { ...cell, geometry: compact }
  })
  const bodyCells = useMemo(() => geometry && built ? compactCells(built.bodyCells) : [], [built, geometry, mobile])
  const glassCells = useMemo(() => geometry && built ? compactCells(built.glassCells) : [], [built, geometry, mobile])
  useEffect(() => {
    if (!geometry || !built || reportedGeometry.current === geometry) return
    reportedGeometry.current = geometry
    onPrepared?.()
  }, [built, geometry, onPrepared])
  const surface = useMemo(createBuildingSurfaceTexture, [])
  const facade = useMemo(createBuildingFacadeSurfaceTexture, [])
  const material = useMemo(() => new MeshStandardMaterial({ map: surface, vertexColors: true, roughness: 0.93, side: DoubleSide }), [surface])
  const facadeMaterial = useMemo(() => new MeshStandardMaterial({ map: facade, vertexColors: true, roughness: 0.94, side: DoubleSide }), [facade])
  const glassMaterial = useMemo(createBuildingGlassMaterial, [])
  const collider = useMemo(() => {
    const position = geometry?.body.getAttribute('position'), indices = geometry?.body.getIndex()
    return position && indices && position.count >= 3 && indices.count >= 3
      ? [position.array, indices.array] as [ArrayLike<number>, ArrayLike<number>] : null
  }, [geometry])
  useEffect(() => () => {
    bodyCells.forEach(({ geometry }) => geometry.dispose())
    glassCells.forEach(({ geometry }) => geometry.dispose())
    geometry?.body.dispose(); geometry?.glass.dispose()
  }, [geometry, bodyCells, glassCells])
  useEffect(() => () => {
    material.dispose(); facadeMaterial.dispose(); glassMaterial.dispose(); surface.dispose(); facade.dispose()
  }, [material, facadeMaterial, glassMaterial, surface, facade])
  return <>
    <RigidBody type="fixed" colliders={false} friction={1} restitution={0}>
      {collider && <TrimeshCollider args={collider} />}
    </RigidBody>
    {bodyCells.map(({ key, geometry }) => <mesh key={key} name="building-body" geometry={geometry}
      material={[material, facadeMaterial]} castShadow={!mobile} receiveShadow={!mobile} dispose={null} />)}
    {glassCells.map(({ key, geometry }) => <mesh key={key} name="building-glass" geometry={geometry}
      material={glassMaterial} castShadow={!mobile} receiveShadow={!mobile} dispose={null} />)}
  </>
}

const AmbientSound = ({ root }: { root: { current: Group | null } }) => {
  const { getContext, getDestination } = useWorldAudio()
  const habitat = useMemo(() => createAmbientHabitat(ROAD_RENDER_POINTS), [])
  const audio = useRef<ReturnType<typeof createAmbientAudio> | null>(null)
  const startAudio = useRef<(() => void) | null>(null)
  const scratch = useMemo(() => ({ position: new Vector3(), forward: new Vector3(), ahead: new Vector3() }), [])
  const nextUpdate = useRef(0)
  const nextVrStart = useRef(0)

  useEffect(() => {
    let active = true, starting = false
    const start = () => {
      if (starting) return
      try {
        const context = getContext()
        const connect = () => {
          if (active && !audio.current) audio.current = createAmbientAudio(context, getDestination(), habitat.sites)
        }
        if (context.state === 'suspended') {
          starting = true
          void context.resume().then(connect).catch(() => undefined).finally(() => { starting = false })
        } else connect()
      } catch {
        // 音声を利用できない端末では無音のまま移動できる。
      }
    }
    startAudio.current = start
    window.addEventListener('pointerdown', start, { passive: true })
    window.addEventListener('keydown', start)
    return () => {
      active = false
      startAudio.current = null
      window.removeEventListener('pointerdown', start)
      window.removeEventListener('keydown', start)
      audio.current?.dispose()
      audio.current = null
    }
  }, [getContext, getDestination, habitat])

  useFrame(({ camera, clock, gl }) => {
    if (!root.current || clock.elapsedTime < nextUpdate.current) return
    nextUpdate.current = clock.elapsedTime + 0.25
    if (gl.xr.isPresenting && !audio.current && clock.elapsedTime >= nextVrStart.current) {
      nextVrStart.current = clock.elapsedTime + 2
      startAudio.current?.()
    }
    if (!audio.current) return
    camera.getWorldPosition(scratch.position)
    camera.getWorldDirection(scratch.forward)
    scratch.ahead.copy(scratch.position).add(scratch.forward)
    root.current.worldToLocal(scratch.position)
    root.current.worldToLocal(scratch.ahead)
    scratch.forward.copy(scratch.ahead).sub(scratch.position).normalize()
    const { x, y, z } = scratch.position
    audio.current.update({ x, y, z, forwardX: scratch.forward.x, forwardZ: scratch.forward.z,
      tunnel: habitat.getTunnelAmount(x, y, z) })
  })
  return null
}

const HorizonWoodland = ({ material }: { material: Material }) => {
  const instances = useMemo(() => createHorizonWoodland(ROAD_RENDER_POINTS), [])
  return <WoodlandInstances instances={instances} material={material} />
}

const Terrain = ({ points, woodlandMaterial, geometries, terrainCollision, mobile = false, roadOcclusion, batchSize = 384, preparedTerrainCells, preparedDistantCells, onPrepared }: {
  points: readonly RoadPoint[]
  woodlandMaterial: Material; geometries: TerrainGeometryResult; terrainCollision: CollisionMesh; mobile?: boolean
  roadOcclusion?: RoadOcclusion; batchSize?: 384 | 480
  preparedTerrainCells?: ReturnType<typeof partitionIndexedGeometry>
  preparedDistantCells?: ReturnType<typeof partitionIndexedGeometry>
  onPrepared?: (error?: unknown) => void
}) => {
  const scene = useThree((state) => state.scene)
  const onPreparedRef = useRef(onPrepared)
  onPreparedRef.current = onPrepared
  const renderCells = useRef<Group>(null)
  const terrainCells = useMemo(() => {
    const cells = preparedTerrainCells ?? partitionIndexedGeometry(
      mobile ? geometries.distant ?? geometries.terrain : geometries.terrain,
      mobile ? MOBILE_TERRAIN_RENDER_CELL_SIZE_METERS : TERRAIN_RENDER_CELL_SIZE_METERS)
    // 省メモリ版の地形UVはシェーダーで位置から算出する。
    if (mobile) for (const { geometry } of cells) geometry.deleteAttribute('uv')
    return cells
  }, [geometries, mobile, preparedTerrainCells])
  const distantCells = useMemo(() => preparedDistantCells ?? (!mobile && geometries.distant
    ? partitionIndexedGeometry(geometries.distant, TERRAIN_RENDER_CELL_SIZE_METERS) : []), [geometries, mobile, preparedDistantCells])
  const visibility = useMemo(() => {
    const distant = new Map(distantCells.map(({ key, geometry }) => [key, geometry]))
    return createGeometryVisibility(new Map(terrainCells.flatMap(({ key, geometry }) => {
      const simplified = distant.get(key)
      return simplified ? [[geometry, simplified] as const] : []
    })))
  }, [terrainCells, distantCells])
  useLayoutEffect(() => {
    if (mobile) return
    const remove = addSceneBeforeRender(scene, (...args) => {
      const [renderer, , camera] = args
      if (renderCells.current) visibility.update(renderCells.current, camera, renderer.xr.isPresenting)
    })
    return () => {
      remove()
      renderCells.current?.children.forEach((child) => { child.visible = true })
    }
  }, [scene, visibility, mobile])
  const emptyDistantGeometry = useMemo(createEmptyRoadSurfaceGeometry, [])
  const [distantTerrainBuild, setDistantTerrainBuild] = useState<{
    points: readonly RoadPoint[]; horizon: BufferGeometry; surroundings: BufferGeometry
    horizonCells: ReturnType<typeof partitionIndexedGeometry>
    surroundingCells: ReturnType<typeof partitionIndexedGeometry>
  } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const build = async () => {
      let horizon: BufferGeometry | null = null, surroundings: BufferGeometry | null = null
      let horizonCells: ReturnType<typeof partitionIndexedGeometry> = []
      let surroundingCells: ReturnType<typeof partitionIndexedGeometry> = []
      const dispose = () => {
        horizonCells.forEach(({ geometry }) => geometry.dispose())
        surroundingCells.forEach(({ geometry }) => geometry.dispose())
        horizon?.dispose(); surroundings?.dispose()
      }
      try {
        horizon = await createShizuokaHorizonGeometryInSlices(points, { maxSliceMs: 2, signal: controller.signal })
        surroundings = await createShizuokaSurroundingsInSlices(points, { maxSliceMs: 2, signal: controller.signal })
        horizonCells = await partitionIndexedGeometryInSlices(horizon, 960, { maxSliceMs: 2, signal: controller.signal })
        surroundingCells = await partitionIndexedGeometryInSlices(surroundings, 960, { maxSliceMs: 2, signal: controller.signal })
        if (controller.signal.aborted) dispose()
        else setDistantTerrainBuild({ points, horizon, surroundings, horizonCells, surroundingCells })
      } catch (error) {
        dispose()
        if (!controller.signal.aborted) {
          console.error('遠景地形の分割生成に失敗しました', error)
          onPreparedRef.current?.(error)
        }
      }
    }
    void build()
    return () => controller.abort()
  }, [points])
  useEffect(() => () => {
    if (!distantTerrainBuild) return
    distantTerrainBuild.horizonCells.forEach(({ geometry }) => geometry.dispose())
    distantTerrainBuild.surroundingCells.forEach(({ geometry }) => geometry.dispose())
    distantTerrainBuild.horizon.dispose(); distantTerrainBuild.surroundings.dispose()
  }, [distantTerrainBuild])
  useEffect(() => () => { emptyDistantGeometry.dispose() }, [emptyDistantGeometry])
  const horizon = distantTerrainBuild?.horizon ?? emptyDistantGeometry
  const surroundings = distantTerrainBuild?.surroundings ?? emptyDistantGeometry
  const horizonCells = distantTerrainBuild?.horizonCells ?? []
  const surroundingCells = distantTerrainBuild?.surroundingCells ?? []
  const [forestCanopyBuild, setForestCanopyBuild] = useState<{
    points: readonly RoadPoint[]; geometries: TerrainGeometryResult; horizon: BufferGeometry
    surroundings: BufferGeometry; mobile: boolean; surfaces: BufferGeometry[]
    cells: Array<{ key: string; geometry: BufferGeometry; layer: number }>
  } | null>(null)
  useEffect(() => {
    setForestCanopyBuild(null)
    const controller = new AbortController()
    const surfaces: BufferGeometry[] = []
    const cells: Array<{ key: string; geometry: BufferGeometry; layer: number }> = []
    const source = (mobile
      ? [geometries.canopySurface ?? geometries.distant ?? geometries.terrain, horizon, surroundings]
      : [geometries.terrain, horizon, surroundings]).filter(surface =>
        (surface.getAttribute('position')?.count ?? 0) >= 3 && (surface.getIndex()?.count ?? 0) >= 3)
    const build = async () => {
      try {
        for (let index = 0; index < source.length; index++) {
          const surface = source[index]
          const canopy = await createDistantForestCanopyInSlices(surface, points,
            mobile || index === 0 ? 1 : 4, !mobile && index > 0, index === 0 && mobile ? 25 : 300,
            { maxSliceMs: 2, signal: controller.signal })
          surfaces.push(canopy)
          if (mobile) canopy.deleteAttribute('uv')
          const layerCells = (canopy.getAttribute('position')?.count ?? 0) >= 3 && (canopy.getIndex()?.count ?? 0) >= 3
            ? await partitionIndexedGeometryInSlices(canopy, mobile ? 224 : 480,
              { maxSliceMs: 2, signal: controller.signal }) : []
          cells.push(...layerCells.map(cell => ({ ...cell, layer: index })))
        }
        if (!controller.signal.aborted) setForestCanopyBuild({ points, geometries, horizon, surroundings, mobile, surfaces, cells })
        else {
          cells.forEach(({ geometry }) => geometry.dispose())
          surfaces.forEach(surface => surface.dispose())
        }
      } catch (error) {
        cells.forEach(({ geometry }) => geometry.dispose())
        surfaces.forEach(surface => surface.dispose())
        if (!controller.signal.aborted) {
          console.error('遠景林冠の分割生成に失敗しました', error)
          onPreparedRef.current?.(error)
        }
      }
    }
    void build()
    return () => controller.abort()
  }, [geometries, horizon, surroundings, mobile, points])
  useEffect(() => () => {
    forestCanopyBuild?.surfaces.forEach(surface => surface.dispose())
  }, [forestCanopyBuild])
  const forestCanopies = forestCanopyBuild?.points === points && forestCanopyBuild.geometries === geometries
    && forestCanopyBuild.horizon === horizon && forestCanopyBuild.surroundings === surroundings
    && forestCanopyBuild.mobile === mobile ? forestCanopyBuild.surfaces : []
  const forestCanopyCells = forestCanopyBuild?.points === points && forestCanopyBuild.geometries === geometries
    && forestCanopyBuild.horizon === horizon && forestCanopyBuild.surroundings === surroundings
    && forestCanopyBuild.mobile === mobile ? forestCanopyBuild.cells : []
  const terrainDetailsReady = distantTerrainBuild?.points === points
    && forestCanopyBuild?.points === points && forestCanopyBuild.geometries === geometries
    && forestCanopyBuild.horizon === horizon && forestCanopyBuild.surroundings === surroundings
    && forestCanopyBuild.mobile === mobile
  const reportedPoints = useRef<readonly RoadPoint[] | null>(null)
  useEffect(() => {
    if (!terrainDetailsReady || !onPrepared || reportedPoints.current === points) return
    reportedPoints.current = points
    onPrepared()
  }, [onPrepared, points, terrainDetailsReady])
  const forestCanopyTexture = useMemo(createDistantWoodlandTexture, [])
  const forestCanopyMaterial = useMemo(() => {
    const material = new MeshStandardMaterial({
      map: forestCanopyTexture, bumpMap: forestCanopyTexture, bumpScale: 0.65,
      vertexColors: true, roughness: 1, alphaHash: true,
    })
    material.customProgramCacheKey = () => mobile ? 'forest-canopy-world-uv' : 'forest-canopy-vertex-uv'
    // 飛行で林冠へ近づいたときは面を消し、既存の樹木を表示する。
    material.onBeforeCompile = shader => {
      // モバイル林冠の画像座標は位置から復元し、頂点ごとのUVを転送しない。
      if (mobile) shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
        #ifdef USE_MAP
          vMapUv = (mapTransform * vec3(position.xz / 40.0, 1.0)).xy;
        #endif
        #ifdef USE_BUMPMAP
          vBumpMapUv = (bumpMapTransform * vec3(position.xz / 40.0, 1.0)).xy;
        #endif
      `)
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphahash_fragment>', `
        float canopyDistance = length(vViewPosition);
        if (canopyDistance < 80.0) discard;
        if (canopyDistance < 160.0 &&
            smoothstep(80.0, 160.0, canopyDistance) < getAlphaHashThreshold(vPosition)) discard;
      `)
    }
    return material
  }, [forestCanopyTexture, mobile])
  const surroundingTrees = useMemo(() => mobile ? [] : createSurroundingWoodland(surroundings, points), [surroundings, mobile, points])
  const terrainTexture = useMemo(createTerrainTexture, [])
  const terrainNormal = useMemo(createTerrainNormalTexture, [])
  const drainageTexture = useMemo(createDrainageConcreteTexture, [])
  const terrainMaterial = useMemo(() => {
    const material = new MeshStandardMaterial({ map: terrainTexture, normalMap: terrainNormal, vertexColors: true, roughness: 1 })
    if (mobile) useWorldTerrainUv(material)
    return material
  }, [terrainTexture, terrainNormal, mobile])
  const horizonMaterial = useMemo(() => new MeshStandardMaterial({ map: terrainTexture, vertexColors: true, roughness: 1 }), [terrainTexture])
  const drainageMaterial = useMemo(() => new MeshStandardMaterial({ map: drainageTexture, roughness: 0.96 }), [drainageTexture])
  const budgetEntries = useMemo(() => !mobile ? [] : [
    ...terrainCells.map(({ key, geometry }) => ({ key: `terrain-${key}`, name: 'terrain', geometry, material: terrainMaterial })),
    ...horizonCells.map(({ key, geometry }) => ({ key: `horizon-${key}`, name: 'horizon', geometry, material: horizonMaterial })),
    ...surroundingCells.map(({ key, geometry }) => ({ key: `surroundings-${key}`, name: 'surroundings', geometry, material: horizonMaterial })),
    ...forestCanopyCells.map(({ key, geometry, layer }) => ({ key: `canopy-${layer}-${key}`, name: `forest-canopy-${layer}`, geometry, material: forestCanopyMaterial })),
  ], [mobile, terrainCells, horizonCells, surroundingCells, forestCanopyCells, terrainMaterial, horizonMaterial, forestCanopyMaterial])
  const mobileSourceGeometries = useMemo(() => mobile ? [
    geometries.terrain, geometries.distant, geometries.canopySurface, geometries.collisionSurface, ...forestCanopies,
  ].filter((geometry): geometry is BufferGeometry => !!geometry) : [], [geometries, forestCanopies, mobile])
  const colliders = useMemo(() => [geometries.drainage, horizon, surroundings].flatMap((geometry) => {
    const position = geometry.getAttribute('position')
    const index = geometry.getIndex()
    return position && index && index.count > 0 ? [[position.array, index.array] as [ArrayLike<number>, ArrayLike<number>]] : []
  }), [geometries, horizon, surroundings])
  useEffect(() => () => {
    terrainCells.forEach(({ geometry }) => geometry.dispose())
    distantCells.forEach(({ geometry }) => geometry.dispose())
    horizonCells.forEach(({ geometry }) => geometry.dispose())
    surroundingCells.forEach(({ geometry }) => geometry.dispose())
    forestCanopyCells.forEach(({ geometry }) => geometry.dispose())
    forestCanopyMaterial.dispose()
    forestCanopyTexture.dispose()
    geometries.terrain.dispose()
    geometries.distant?.dispose()
    geometries.canopySurface?.dispose()
    geometries.collisionSurface?.dispose()
    geometries.drainage.dispose()
    terrainMaterial.dispose()
    horizonMaterial.dispose()
    drainageMaterial.dispose()
    terrainTexture.dispose()
    terrainNormal.dispose()
    drainageTexture.dispose()
  }, [terrainCells, distantCells, horizonCells, surroundingCells, forestCanopyCells, forestCanopyMaterial, forestCanopyTexture, horizon, surroundings, geometries, terrainMaterial, horizonMaterial, drainageMaterial, terrainTexture, terrainNormal, drainageTexture])

  return (
    <>
    <RigidBody type="fixed" colliders={false} restitution={0} friction={1}>
      <TrimeshCollider args={terrainCollision} />
      {colliders.map((args, index) => <TrimeshCollider key={index} args={args} />)}
      <group ref={renderCells}>
        {mobile ? <BudgetTerrainBatches entries={budgetEntries} roadOcclusion={roadOcclusion}
          sourceGeometries={mobileSourceGeometries} batchSize={batchSize} /> : <>
        {terrainCells.map(({ key, geometry }) => <mesh key={key} name="terrain" geometry={geometry} material={terrainMaterial} receiveShadow dispose={null} />)}
        {horizonCells.map(({ key, geometry }) => <mesh key={`horizon-${key}`} name="horizon" geometry={geometry} material={horizonMaterial} dispose={null} />)}
        {surroundingCells.map(({ key, geometry }) => <mesh key={`surroundings-${key}`} name="surroundings" geometry={geometry} material={horizonMaterial} dispose={null} />)}
        {forestCanopyCells.map(({ key, geometry, layer }, i) => <mesh key={`forest-canopy-${key}-${i}`} name={`forest-canopy-${layer}`} geometry={geometry} material={forestCanopyMaterial} dispose={null} />)}
        </>}
      </group>
      <mesh geometry={geometries.drainage} material={drainageMaterial} receiveShadow dispose={null} />
    </RigidBody>
    {!mobile && <WoodlandInstances instances={surroundingTrees} material={woodlandMaterial} />}
    </>
  )
}

const RoadsideThicket = ({ points, surface }: { points: readonly RoadPoint[]; surface: DataTexture }) => {
  const plants = useMemo(() => createRoadsideThicket(points), [points])
  const instances = useMemo(() => createThicketInstances(plants), [plants])
  const geometry = useMemo(createThicketGeometry, [])
  const distantGeometry = useMemo(createDistantThicketGeometry, [])
  const material = useMemo(() => new MeshStandardMaterial({
    map: surface, vertexColors: true, roughness: 1, side: DoubleSide, alphaTest: 0.36,
  }), [surface])
  useEffect(() => () => { geometry.dispose(); distantGeometry.dispose(); material.dispose() }, [geometry, distantGeometry, material])
  return <CanopyInstances instances={instances} nearGeometry={geometry} farGeometry={distantGeometry}
    material={material} nearDistance={35} cellSize={32} individualDistance />
}

const RoadLeafLitter = ({ points }: { points: readonly RoadPoint[] }) => {
  const meshRef = useRef<InstancedMesh>(null)
  const leaves = useMemo(() => createRoadLeafLitter(points), [points])
  const geometry = useMemo(createFallenLeafGeometry, [])
  const material = useMemo(() => new MeshStandardMaterial({
    vertexColors: true, roughness: 1, side: DoubleSide,
  }), [])

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const up = new Vector3(0, 1, 0)
    leaves.forEach(({ position, heading, grade, crossGrade, yaw, scale, color }, index) => {
      const normal = new Vector3(-grade * Math.sin(heading) + crossGrade * Math.cos(heading), 1,
        -grade * Math.cos(heading) - crossGrade * Math.sin(heading)).normalize()
      const rotation = new Quaternion().setFromUnitVectors(up, normal)
        .multiply(new Quaternion().setFromAxisAngle(up, yaw))
      mesh.setMatrixAt(index, new Matrix4().compose(new Vector3(...position), rotation, new Vector3(scale, scale, scale)))
      mesh.setColorAt(index, new Color(color))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [leaves])
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  return <instancedMesh ref={meshRef} args={[geometry, material, leaves.length]} receiveShadow />
}

const DistantLandscape = () => {
  const sea = useMemo(() => createSeaMaterial(COLORS.sea), [])
  useEffect(() => () => { sea.dispose() }, [sea])
  return (
    <group>
      <mesh position={[10600, -73.87, 11150]} rotation={[-Math.PI / 2, 0, 0]} material={sea}>
        <planeGeometry args={[38800, 17700]} />
      </mesh>
      <mesh position={[16500, -73.87, -3850]} rotation={[-Math.PI / 2, 0, 0]} material={sea}>
        <planeGeometry args={[27000, 12300]} />
      </mesh>
    </group>
  )
}

const SpatialInstanceCell = ({ entries, geometry, material, castShadow }: {
  entries: readonly SpatialInstance[]; geometry: BufferGeometry; material: Material; castShadow: boolean
}) => {
  const meshRef = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    entries.forEach(({ matrix, color }, index) => {
      mesh.setMatrixAt(index, matrix)
      if (color) mesh.setColorAt(index, color)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [entries])
  return <instancedMesh ref={meshRef} args={[geometry, material, entries.length]}
    castShadow={castShadow} receiveShadow={castShadow} dispose={null} />
}

const SpatialInstances = ({ instances, geometry, material, castShadow = true, maxDistance, cellSize = 64 }: {
  instances: readonly SpatialInstance[]; geometry: BufferGeometry; material: Material; castShadow?: boolean; maxDistance?: number; cellSize?: number
}) => {
  const cells = useMemo(() => groupSpatialInstances(instances, maxDistance === undefined ? undefined : cellSize), [instances, maxDistance, cellSize])
  const hierarchy = useMemo(() => maxDistance === undefined ? null : createDistanceLodHierarchy(
    cells.map(({ entries }) => createDistanceLimitedInstanceCell(entries, geometry, material, maxDistance, castShadow)),
    cellSize * 4), [cells, geometry, material, maxDistance, castShadow, cellSize])
  useEffect(() => () => { if (hierarchy) disposeDistanceLodHierarchy(hierarchy) }, [hierarchy])
  if (hierarchy) return <primitive object={hierarchy} />
  return <>{cells.map(({ key, entries }) => <SpatialInstanceCell key={key} entries={entries}
    geometry={geometry} material={material} castShadow={castShadow} />)}</>
}

const CanopyLodCell = ({ entries, nearGeometry, farGeometry, material, detailedGeometry, detailedMaterial, farMaterial, castShadow = true, nearDistance, maxDistance, receiveShadow, individualDistance, fade }: {
  entries: readonly SpatialInstance[]; nearGeometry: BufferGeometry; farGeometry: BufferGeometry; material: Material; detailedGeometry?: BufferGeometry; detailedMaterial?: Material; farMaterial?: Material; castShadow?: boolean; nearDistance?: number; maxDistance?: number; receiveShadow?: boolean; individualDistance?: boolean; fade?: CanopyFadeMaterials | null
}) => {
  const lod = useMemo(() => fade
    ? createFadingCanopyLodCell(entries, detailedGeometry, nearGeometry, farGeometry, fade, castShadow, receiveShadow)
    : createCanopyLodCell(entries, nearGeometry, farGeometry, material, detailedGeometry, detailedMaterial, farMaterial, castShadow, nearDistance, maxDistance, receiveShadow, individualDistance),
    [entries, nearGeometry, farGeometry, material, detailedGeometry, detailedMaterial, farMaterial, castShadow, nearDistance, maxDistance, receiveShadow, individualDistance, fade])
  useEffect(() => () => disposeCanopyLodCell(lod), [lod])
  return <primitive object={lod} />
}

const CanopyInstances = ({ instances, nearGeometry, farGeometry, material, detailedGeometry, detailedMaterial, farMaterial, castShadow = true, nearDistance, cellSize, maxDistance, receiveShadow, individualDistance, anchorHeight, endFadeWidth, detailDistance }: {
  instances: readonly SpatialInstance[]; nearGeometry: BufferGeometry; farGeometry: BufferGeometry; material: Material; detailedGeometry?: BufferGeometry; detailedMaterial?: Material; farMaterial?: Material; castShadow?: boolean; nearDistance?: number; cellSize?: number; maxDistance?: number; receiveShadow?: boolean; individualDistance?: boolean; anchorHeight?: number; endFadeWidth?: number; detailDistance?: number
}) => {
  const cells = useMemo(() => groupSpatialInstances(instances, cellSize ?? (detailedGeometry ? CANOPY_DETAIL_CELL_SIZE_METERS : CANOPY_CELL_SIZE_METERS)), [instances, detailedGeometry, cellSize])
  const fadeCamera = useMemo(() => new Vector3(), [])
  const fade = useMemo(() => individualDistance
    ? createCanopyFadeMaterials(detailedMaterial ?? material, material, farMaterial ?? material, fadeCamera,
      nearDistance ?? CANOPY_LOD_DISTANCE_METERS, !!detailedGeometry, maxDistance, anchorHeight, endFadeWidth, detailDistance)
    : null, [individualDistance, detailedMaterial, material, farMaterial, fadeCamera, nearDistance, detailedGeometry, maxDistance, anchorHeight, endFadeWidth, detailDistance])
  useFrame(({ camera }) => { if (fade) camera.getWorldPosition(fadeCamera) }, -10)
  useEffect(() => () => { if (fade) disposeCanopyFadeMaterials(fade) }, [fade])
  const hierarchy = useMemo(() => maxDistance === undefined ? null : createDistanceLodHierarchy(
    cells.map(({ entries }) => fade
      ? createFadingCanopyLodCell(entries, detailedGeometry, nearGeometry, farGeometry, fade, castShadow, receiveShadow)
      : createCanopyLodCell(entries, nearGeometry, farGeometry, material, detailedGeometry,
        detailedMaterial, farMaterial, castShadow, nearDistance, maxDistance, receiveShadow, individualDistance)),
    Math.max(128, (cellSize ?? (detailedGeometry ? CANOPY_DETAIL_CELL_SIZE_METERS : CANOPY_CELL_SIZE_METERS)) * 4)),
    [cells, nearGeometry, farGeometry, material, detailedGeometry, detailedMaterial, farMaterial, castShadow,
      nearDistance, maxDistance, receiveShadow, individualDistance, cellSize, fade])
  useEffect(() => () => { if (hierarchy) disposeDistanceLodHierarchy(hierarchy) }, [hierarchy])
  if (hierarchy) return <primitive object={hierarchy} />
  return <>{cells.map(({ key, entries }) => <CanopyLodCell key={key} entries={entries}
    nearGeometry={nearGeometry} farGeometry={farGeometry} material={material} detailedGeometry={detailedGeometry} detailedMaterial={detailedMaterial} farMaterial={farMaterial}
    castShadow={castShadow} nearDistance={nearDistance} receiveShadow={receiveShadow} individualDistance={individualDistance} fade={fade} />)}</>
}

// 道路から離れた林内も、飛行で近づいた樹木だけ枝と樹冠を詳しく表示する。
const WoodlandInstances = ({ instances, material }: { instances: readonly SpatialInstance[]; material: Material }) => {
  const billboardCamera = useMemo(() => new Vector3(), [])
  useFrame(({ camera }) => { camera.getWorldPosition(billboardCamera) }, -11)
  const near = useMemo(() => createHorizonWoodlandGeometry(true), [])
  const far = useMemo(() => createHorizonWoodlandGeometry(), [])
  const nearMaterial = useMemo(() => { const copy = material.clone(); copy.side = DoubleSide; return copy }, [material])
  const billboard = useMemo(() => {
    const { geometry, texture } = bakeTreeBillboard([{ geometry: far }])
    return { geometry, texture, material: createTreeBillboardMaterial(texture, billboardCamera) }
  }, [far, billboardCamera])
  useEffect(() => () => {
    near.dispose(); far.dispose(); nearMaterial.dispose()
    billboard.geometry.dispose(); billboard.texture.dispose(); billboard.material.dispose()
  }, [near, far, nearMaterial, billboard])
  const trunks = useMemo(() => instances.map(({ matrix }): TreeTrunkInstance => ({ matrix, kind: 'woodland' })), [instances])
  return <>
    <TreeTrunkColliders trees={trunks} />
    <CanopyInstances instances={instances} detailedGeometry={near} nearGeometry={far} farGeometry={billboard.geometry}
      detailedMaterial={nearMaterial} material={material} farMaterial={billboard.material}
      castShadow={false} detailDistance={45} nearDistance={110} maxDistance={HORIZON_WOODLAND_DRAW_DISTANCE} cellSize={240} individualDistance />
  </>
}

const TreeTrunkColliders = ({ trees, cellSize = 128, onPrepared }: { trees: readonly TreeTrunkInstance[]; cellSize?: number; onPrepared?: (error?: unknown) => void }) => {
  const [build, setBuild] = useState<{ trees: readonly TreeTrunkInstance[]; cellSize: number;
    cells: ReturnType<typeof createTreeTrunkColliders> } | null>(null)
  const onPreparedRef = useRef(onPrepared)
  onPreparedRef.current = onPrepared
  const reportedCells = useRef<ReturnType<typeof createTreeTrunkColliders> | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void createTreeTrunkCollidersInSlices(trees, cellSize, { maxSliceMs: 2, signal: controller.signal }).then(cells => {
      if (!controller.signal.aborted) setBuild({ trees, cellSize, cells })
    }).catch(error => {
      if (!controller.signal.aborted) {
        console.error('幹の衝突形状の分割生成に失敗しました', error)
        onPreparedRef.current?.(error)
      }
    })
    return () => controller.abort()
  }, [trees, cellSize])
  const cells = build?.trees === trees && build.cellSize === cellSize ? build.cells : []
  useEffect(() => {
    if (reportedCells.current === cells || build?.trees !== trees || build.cellSize !== cellSize) return
    reportedCells.current = cells
    onPrepared?.()
  }, [build, cellSize, cells, onPrepared, trees])
  return <RigidBody type="fixed" colliders={false} friction={1} restitution={0}>
    {cells.map(({ key, args }) => <TrimeshCollider key={key} args={args} />)}
  </RigidBody>
}

const UnderstoryInstances = ({ instances, near, far, material, cellSize = UNDERSTORY_CELL_METERS, nearDistance, endDistance }: {
  instances: readonly SpatialInstance[]; near: BufferGeometry; far: BufferGeometry; material: Material
  cellSize?: number; nearDistance?: number; endDistance?: number
}) => {
  const hierarchy = useMemo(() => createUnderstoryLodHierarchy(instances, near, far, material, cellSize, nearDistance, endDistance),
    [instances, near, far, material, cellSize, nearDistance, endDistance])
  useEffect(() => () => disposeDistanceLodHierarchy(hierarchy), [hierarchy])
  return <primitive object={hierarchy} />
}

// 地形に沿った薄い接地影を区画単位で表示する。
const ForestContactShadows = ({ trees, points }: { trees: readonly ForestContactTree[]; points: readonly RoadPoint[] }) => {
  const group = useRef<Group>(null)
  const scene = useThree(state => state.scene)
  const cameraPosition = useMemo(() => new Vector3(), [])
  const source = useMemo(() => createForestContactGeometry(trees, points, getRouteSegmentIndex(points)), [trees, points])
  const cells = useMemo(() => partitionIndexedGeometry(source, FOREST_CONTACT_CELL_METERS), [source])
  const lastCamera = useMemo(() => new Vector3(Infinity, Infinity, Infinity), [cells])
  const xrCull = useMemo(() => ({
    inverse: new Matrix4(), eyes: [] as Vector3[], previous: [] as Vector3[], valid: false,
  }), [cells])
  const texture = useMemo(createForestContactTexture, [])
  const material = useMemo(() => new MeshBasicMaterial({
    map: texture, color: '#202719', transparent: true, opacity: 0.55, depthWrite: false,
  }), [texture])
  useLayoutEffect(() => {
    const remove = addSceneBeforeRender(scene, (renderer, _scene, camera) => {
      const root = group.current
      if (!renderer.xr.isPresenting || !root) return
      const eyes = (camera as ArrayCamera).isArrayCamera ? (camera as ArrayCamera).cameras : null
      const count = eyes?.length || 1
      if (xrCull.eyes.length !== count) {
        xrCull.eyes = Array.from({ length: count }, () => new Vector3())
        xrCull.previous = Array.from({ length: count }, () => new Vector3())
        xrCull.valid = false
      }
      xrCull.inverse.copy(root.matrixWorld).invert()
      let changed = !xrCull.valid
      for (let i = 0; i < count; i++) {
        xrCull.eyes[i].setFromMatrixPosition((eyes?.[i] ?? camera).matrixWorld).applyMatrix4(xrCull.inverse)
        if (xrCull.eyes[i].distanceToSquared(xrCull.previous[i]) >= FOREST_CONTACT_CULL_STEP_METERS ** 2) changed = true
      }
      if (!changed) return
      xrCull.valid = true
      for (let i = 0; i < count; i++) xrCull.previous[i].copy(xrCull.eyes[i])
      for (const child of root.children) {
        const bounds = (child as import('three').Mesh).geometry.boundingSphere
        if (bounds) child.visible = isForestContactCellVisibleFromEyes(xrCull.eyes, bounds)
      }
    })
    return remove
  }, [scene, xrCull])
  useFrame(({ camera, gl }) => {
    const root = group.current
    if (!root) return
    if (gl.xr.isPresenting) {
      lastCamera.set(Infinity, Infinity, Infinity)
      // 描画フックを外部が置き換えた場合は両眼の区画を残す。
      if (!isSceneBeforeRenderActive(scene)) for (const child of root.children) child.visible = true
      return
    }
    xrCull.valid = false
    camera.getWorldPosition(cameraPosition)
    root.worldToLocal(cameraPosition)
    if (lastCamera.distanceToSquared(cameraPosition) < FOREST_CONTACT_CULL_STEP_METERS ** 2) return
    lastCamera.copy(cameraPosition)
    for (const child of root.children) {
      const bounds = (child as import('three').Mesh).geometry.boundingSphere
      if (bounds) child.visible = isForestContactCellVisible(cameraPosition, bounds)
    }
  })
  useEffect(() => () => {
    cells.forEach(({ geometry }) => geometry.dispose())
    source.dispose(); texture.dispose(); material.dispose()
  }, [cells, source, texture, material])
  return <group ref={group}>{cells.map(({ key, geometry }) =>
    <mesh key={key} geometry={geometry} material={material} dispose={null} />)}</group>
}

// 省メモリ版でも道路脇の草を表示する。遠方の小区画は描画しない。
const MobileRoadsideGrass = ({ points, onPrepared }: { points: readonly RoadPoint[]; onPrepared?: (error?: unknown) => void }) => {
  const root = useRef<Group>(null)
  const onPreparedRef = useRef(onPrepared)
  onPreparedRef.current = onPrepared
  const reportedResources = useRef<unknown>(null)
  const cameraPosition = useMemo(() => new Vector3(), [])
  const previous = useMemo(() => new Vector3(Infinity, Infinity, Infinity), [points])
  const [grassBuild, setGrassBuild] = useState<{ points: readonly RoadPoint[]; resources: ReturnType<typeof createMobileRoadsideGrassCellsInSlices> extends Promise<infer T> ? T : never } | null>(null)
  useEffect(() => {
    setGrassBuild(null)
    const controller = new AbortController()
    const index = getRouteSegmentIndex(points), parking = getSummitParkingLayout(points)
    const sign = OBSERVED_THEATRE_MUSEUM_SIGN, frame = getRouteFrame(points, sign.distanceMeters)
    const sx = frame.point.x + frame.normal.x * sign.lateralOffsetMeters * sign.side
    const sz = frame.point.z + frame.normal.z * sign.lateralOffsetMeters * sign.side
    const isClear = (x: number, z: number, radius: number) =>
      !isNearMappedBuilding(x, z, radius) && !isNearRoadsideParking(x, z, radius) && !isNearRoadsidePullout(x, z, radius)
      && !isNearRoadVerge(x, z, radius) && !isInsideSummitParkingFootprint(x, z, parking, radius)
      && !isInsideDigitalTowerSite(x, z, radius) && Math.hypot(x - sx, z - sz) > sign.widthMeters / 2 + radius
    const build = async () => {
      try {
        const plants = await createRoadsideGrassInSlices(points, index, isClear, true,
          { maxSliceMs: 2, signal: controller.signal })
        const resources = await createMobileRoadsideGrassCellsInSlices(plants,
          createRoadsideGrassSlopeSampler(points, index), { maxSliceMs: 2, signal: controller.signal })
        if (controller.signal.aborted) {
          resources.cells.forEach(({ geometry }) => geometry.dispose())
          resources.base.dispose()
        } else setGrassBuild({ points, resources })
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('路肩草の分割生成に失敗しました', error)
          onPreparedRef.current?.(error)
        }
      }
    }
    void build()
    return () => controller.abort()
  }, [points])
  useEffect(() => () => {
    grassBuild?.resources.cells.forEach(({ geometry }) => geometry.dispose())
    grassBuild?.resources.base.dispose()
  }, [grassBuild])
  const resources = grassBuild?.points === points ? grassBuild.resources : null
  const material = useMemo(createMobileRoadsideGrassMaterial, [])
  const batches = useMemo(() => resources ? createMobileRoadsideGrassBatches(resources.cells, material) : [], [resources, material])
  useEffect(() => {
    if (!resources || reportedResources.current === resources) return
    reportedResources.current = resources
    onPrepared?.()
  }, [onPrepared, resources])
  useFrame(({ camera }) => {
    if (!root.current) return
    camera.getWorldPosition(cameraPosition)
    root.current.worldToLocal(cameraPosition)
    if (previous.distanceToSquared(cameraPosition) < 16) return
    previous.copy(cameraPosition)
    for (const batch of batches) {
      batch.group.visible = batch.bounds.distanceToPoint(cameraPosition) <= 60
      if (!batch.group.visible) continue
      for (const { mesh, bounds } of batch.cells) mesh.visible = bounds.distanceToPoint(cameraPosition) <= 60
    }
  }, -1)
  useEffect(() => () => {
    batches.forEach(batch => batch.restore())
  }, [batches])
  useEffect(() => () => { material.dispose() }, [material])
  return <group ref={root}>{batches.map(({ key, group }) =>
    <primitive key={key} object={group} />)}</group>
}

type MobileForestTreeInstances = {
  broadleaf: SpatialInstance[]; conifer: SpatialInstance[]; trunks: TreeTrunkInstance[]
}
type MobileForestTemplate = {
  geometry: BufferGeometry; baked: ReturnType<typeof bakeTreeBillboard>; surface: MeshStandardMaterial
  billboard: ReturnType<typeof createTreeBillboardMaterial>; fade: CanopyFadeMaterials
}
type MobileForestResource = MobileForestTemplate & {
  cells: ReturnType<typeof createBudgetTreeCell>[]; batches: ReturnType<typeof createBudgetTreeBatches>
}

const EMPTY_MOBILE_FOREST_TREES: MobileForestTreeInstances = { broadleaf: [], conifer: [], trunks: [] }
const EMPTY_MOBILE_FOREST_RESOURCES: MobileForestResource[] = []
const MOBILE_FOREST_GPU_CELLS_PER_FRAME = 4

const disposeMobileForestResources = (resources: readonly MobileForestResource[]) => {
  for (const resource of resources) {
    resource.batches.forEach(batch => batch.dispose())
    resource.cells.forEach(cell => cell.dispose())
  }
}

const createMobileForestResourcesInSlices = async (templates: readonly MobileForestTemplate[],
  trees: MobileForestTreeInstances, cellSize: number, signal: AbortSignal) => {
  const resources: MobileForestResource[] = []
  const cells: ReturnType<typeof createBudgetTreeCell>[] = []
  const batches: ReturnType<typeof createBudgetTreeBatches> = []
  let sliceStartedAt = performance.now()
  const pauseIfNeeded = async () => {
    if (signal.aborted) throw new Error('樹木区画の生成を中止しました')
    if (performance.now() - sliceStartedAt < 2) return
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    sliceStartedAt = performance.now()
    if (signal.aborted) throw new Error('樹木区画の生成を中止しました')
  }
  try {
    for (let species = 0; species < templates.length; species += 1) {
      const template = templates[species], entries = species === 0 ? trees.broadleaf : trees.conifer
      const grouped = new Map<string, SpatialInstance[]>()
      for (const entry of entries) {
        await pauseIfNeeded()
        const elements = entry.matrix.elements
        const key = `${Math.floor(elements[12] / cellSize)}:${Math.floor(elements[14] / cellSize)}`
        const group = grouped.get(key)
        if (group) group.push(entry)
        else grouped.set(key, [entry])
      }
      const cellsForSpecies: ReturnType<typeof createBudgetTreeCell>[] = []
      for (const entriesInCell of grouped.values()) {
        await pauseIfNeeded()
        const cell = createBudgetTreeCell(entriesInCell, template.geometry, template.baked.geometry,
          template.fade.near.surface, template.fade.far.surface, 50, 380)
        cellsForSpecies.push(cell); cells.push(cell)
      }
      const speciesBatches = createBudgetTreeBatches(cellsForSpecies)
      batches.push(...speciesBatches)
      resources.push({ ...template, cells: cellsForSpecies, batches: speciesBatches })
    }
    if (signal.aborted) throw new Error('樹木区画の生成を中止しました')
    return resources
  } catch (error) {
    batches.forEach(batch => batch.dispose())
    cells.forEach(cell => cell.dispose())
    throw error
  }
}

const createMobileForestTreeInstancesInSlices = async (points: readonly RoadPoint[], signal: AbortSignal) => {
  let sliceStartedAt = performance.now()
  const pauseIfNeeded = async () => {
    if (signal.aborted) throw new Error('森林生成を中止しました')
    if (performance.now() - sliceStartedAt < 2) return
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    sliceStartedAt = performance.now()
    if (signal.aborted) throw new Error('森林生成を中止しました')
  }
  const route = createTreeClearanceRouteIndex(points), parking = getSummitParkingLayout(points)
  const stationRange = [points[0]?.distanceMeters ?? 0, points[points.length - 1]?.distanceMeters ?? Infinity] as const
  const utilities = createWindowedUtilityLayout(points)
  const canPlace = (x: number, z: number, scale: number) =>
    shouldKeepForestTree(x, z, scale, points, route, parking) && !isNearMappedBuilding(x, z, scale * 1.2)
  const candidates = [...createAerialCanopyTrees(canPlace, stationRange), ...createOuterCanopyTrees(canPlace, stationRange)]
  const broadleaf: SpatialInstance[] = [], conifer: SpatialInstance[] = [], trunks: TreeTrunkInstance[] = []
  const positions: Array<{ x: number; z: number }> = []
  for (const tree of candidates) {
    await pauseIfNeeded()
    const ground = getTerrainHeight(tree.x, tree.z, points, route)
    const y = getTerrainPlacementHeight(tree.x, tree.z, points, route, ground)
    const vertical = getCanopyTreeHeightScale(tree.scale, tree.species, tree.heightDm, tree.heightConfidence)
    if (!isTreeClearOfUtilityLines(tree.x, y, tree.z, tree.scale, utilities,
      tree.scale * Math.max(1, tree.crownWidthFactor), vertical)) continue
    const scale = new Vector3(...getCanopyTreeScale(tree.scale, tree.crownWidthFactor, 1, 0.9, vertical / tree.scale))
    const matrix = new Matrix4().compose(new Vector3(tree.x, y, tree.z),
      getTreeGrowthRotation(tree.x, tree.z, tree.foliageHue * Math.PI * 2, tree.species,
        scale.y * (tree.species === 'broadleaf' ? 3.30 : 4.08)), scale)
    const entry = { matrix, color: getDistantForestTint(getForestCommunity(tree.x, tree.z), 0.8 + tree.foliageLightness * 0.2) }
    ;(tree.species === 'broadleaf' ? broadleaf : conifer).push(entry)
    trunks.push({ matrix, kind: 'tree' }); positions.push({ x: tree.x, z: tree.z })
  }
  const infill = await createForestInfillInSlices(points, route, positions, (x, y, z, scale) =>
    canPlace(x, z, scale) && isTreeClearOfUtilityLines(x, y, z, scale, utilities), { maxSliceMs: 2, signal })
  sliceStartedAt = performance.now()
  for (const tree of infill) {
    await pauseIfNeeded()
    const scale = new Vector3(...tree.scale)
    const matrix = new Matrix4().compose(new Vector3(tree.x, tree.y, tree.z),
      getTreeGrowthRotation(tree.x, tree.z, tree.yaw, tree.species, scale.y * (tree.species === 'broadleaf' ? 3.30 : 4.08)), scale)
    const color = getDistantForestTint(getForestCommunity(tree.x, tree.z), tree.shade)
    ;(tree.species === 'broadleaf' ? broadleaf : conifer).push({ matrix, color })
    trunks.push({ matrix, kind: tree.near ? 'tree' : 'distant' })
    positions.push(tree)
  }
  const woodland = await createTerrainWoodlandInSlices(points, route, positions, (x, y, z, radius) =>
    canPlace(x, z, radius) && isTreeClearOfUtilityLines(x, y, z, radius, utilities), { maxSliceMs: 2, signal })
  sliceStartedAt = performance.now()
  for (const tree of woodland) {
    await pauseIfNeeded()
    const matrix = tree.matrix.clone().scale(new Vector3(3.8, 3.8, 3.8))
    broadleaf.push({ ...tree, matrix })
    trunks.push({ matrix, kind: 'distant' })
  }
  return { broadleaf, conifer, trunks }
}

// 道路周辺と林内の樹木を共有バッファで描く。
const MobileForest = ({ points, roadOcclusion, cellSize = 96, onPrepared }: {
  points: readonly RoadPoint[]; roadOcclusion: RoadOcclusion; cellSize?: 64 | 96; onPrepared?: (error?: unknown) => void
}) => {
  const root = useRef<Group>(null)
  const cameraPosition = useMemo(() => new Vector3(), [])
  const localCamera = useMemo(() => new Vector3(), [])
  const localEyePositions = useMemo(() => [new Vector3(), new Vector3()], [])
  const surfaceTexture = useMemo(createNearWoodlandTexture, [])
  const onPreparedRef = useRef(onPrepared)
  onPreparedRef.current = onPrepared
  const [treeBuild, setTreeBuild] = useState<{ points: readonly RoadPoint[]; trees: MobileForestTreeInstances } | null>(null)
  const trunkReadyFor = useRef<MobileForestTreeInstances | null>(null)
  const forestReadyFor = useRef<MobileForestResource[] | null>(null)
  const reportedResources = useRef<MobileForestResource[] | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void createMobileForestTreeInstancesInSlices(points, controller.signal).then(trees => {
      if (!controller.signal.aborted) setTreeBuild({ points, trees })
    }).catch(error => {
      if (!controller.signal.aborted) {
        console.error('森林の分割生成に失敗しました', error)
        onPreparedRef.current?.(error)
      }
    })
    return () => controller.abort()
  }, [points])
  const trees = treeBuild?.points === points ? treeBuild.trees : EMPTY_MOBILE_FOREST_TREES
  const templates = useMemo(() => {
    const make = (species: 'broadleaf' | 'conifer') => {
      const geometry = createDistantWoodlandGeometry(species)
      const baked = bakeTreeBillboard([{ geometry }])
      const surface = new MeshStandardMaterial({ map: surfaceTexture, vertexColors: true, roughness: 1, side: DoubleSide })
      const billboard = createTreeBillboardMaterial(baked.texture, cameraPosition)
      const fade = createCanopyFadeMaterials(surface, surface, billboard, localCamera, 38, false, 380, 2.6, 60, undefined, true)
      return { geometry, baked, surface, billboard, fade }
    }
    return [make('broadleaf'), make('conifer')]
  }, [cameraPosition, localCamera, surfaceTexture])
  const [resourceBuild, setResourceBuild] = useState<{
    templates: readonly MobileForestTemplate[]; trees: MobileForestTreeInstances; cellSize: number
    resources: MobileForestResource[]
  } | null>(null)
  useEffect(() => {
    setResourceBuild(null)
    const controller = new AbortController()
    void createMobileForestResourcesInSlices(templates, trees, cellSize, controller.signal).then(resources => {
      if (controller.signal.aborted) disposeMobileForestResources(resources)
      else setResourceBuild({ templates, trees, cellSize, resources })
    }).catch(error => {
      if (!controller.signal.aborted) {
        console.error('樹木描画区画の分割生成に失敗しました', error)
        onPreparedRef.current?.(error)
      }
    })
    return () => controller.abort()
  }, [templates, trees, cellSize])
  const resources = resourceBuild?.templates === templates && resourceBuild.trees === trees
    && resourceBuild.cellSize === cellSize ? resourceBuild.resources : EMPTY_MOBILE_FOREST_RESOURCES
  const resourcesReady = treeBuild?.points === points && resourceBuild?.templates === templates
    && resourceBuild.trees === trees && resourceBuild.cellSize === cellSize
  const activeResources = useRef<readonly MobileForestResource[]>(EMPTY_MOBILE_FOREST_RESOURCES)
  const readyCells = useRef(new Set<ReturnType<typeof createBudgetTreeCell>>())
  const pendingCells = useRef<ReturnType<typeof createBudgetTreeCell>[]>([])
  const nextPendingCell = useRef(0)
  const lastCamera = useMemo(() => new Vector3(Infinity, Infinity, Infinity), [])
  const lastXr = useRef(false)
  useFrame(({ camera, gl }) => {
    if (!root.current) return
    camera.getWorldPosition(cameraPosition)
    const xr = gl.xr.isPresenting
    const eyes = xr ? gl.xr.getCamera().cameras : []
    const eyeCount = Math.min(eyes.length, localEyePositions.length)
    if (eyeCount > 0) {
      localCamera.set(0, 0, 0)
      for (let index = 0; index < eyeCount; index++) {
        localEyePositions[index].setFromMatrixPosition(eyes[index].matrixWorld)
        root.current.worldToLocal(localEyePositions[index])
        localCamera.add(localEyePositions[index])
      }
      localCamera.multiplyScalar(1 / eyeCount)
    } else root.current.worldToLocal(localCamera.copy(cameraPosition))
    const local = localCamera
    if (activeResources.current !== resources) {
      activeResources.current = resources
      readyCells.current.clear()
      pendingCells.current = []
      nextPendingCell.current = 0
      forestReadyFor.current = null
      lastCamera.set(Infinity, Infinity, Infinity)
    }
    if (lastCamera.distanceToSquared(local) >= 25 || lastXr.current !== xr) {
      lastXr.current = xr
      lastCamera.copy(local)
      const candidates: Array<{ cell: ReturnType<typeof createBudgetTreeCell>; distance: number }> = []
      for (const { batches } of resources) for (const batch of batches) {
        batch.group.visible = batch.bounds.distanceToPoint(local) <= 385
        for (const cell of batch.cells) {
          if (!batch.group.visible) {
            cell.group.visible = false
            cell.releaseGpu()
            readyCells.current.delete(cell)
            continue
          }
          cell.update(local)
          if (cell.group.visible && (xr
            ? isOccludedFromAllViews(localEyePositions, cell.bounds, roadOcclusion, eyeCount)
            : roadOcclusion(local, cell.bounds))) cell.group.visible = false
          if (cell.group.visible && readyCells.current.has(cell)) continue
          if (cell.group.visible) candidates.push({ cell, distance: cell.bounds.distanceToPoint(local) })
          cell.group.visible = false
          cell.releaseGpu()
          readyCells.current.delete(cell)
        }
      }
      candidates.sort((a, b) => a.distance - b.distance)
      pendingCells.current = candidates.map(({ cell }) => cell)
      nextPendingCell.current = 0
    }
    // 1区画単位で描画を始め、1フレーム4区画までに抑えてGPU転送の山を分散する。
    for (let loaded = 0; loaded < MOBILE_FOREST_GPU_CELLS_PER_FRAME
      && nextPendingCell.current < pendingCells.current.length; loaded++) {
      const cell = pendingCells.current[nextPendingCell.current++]
      cell.markGpuUsed()
      cell.group.visible = true
      readyCells.current.add(cell)
    }
    if (nextPendingCell.current >= pendingCells.current.length) {
      pendingCells.current = []
      nextPendingCell.current = 0
    }
    if (resourcesReady && pendingCells.current.length === 0 && nextPendingCell.current === 0) {
      forestReadyFor.current = resources
      if (trunkReadyFor.current === trees && reportedResources.current !== resources) {
        reportedResources.current = resources
        onPreparedRef.current?.()
      }
    }
  }, -1)
  useEffect(() => () => {
    if (resourceBuild) disposeMobileForestResources(resourceBuild.resources)
  }, [resourceBuild])
  useEffect(() => () => {
    for (const template of templates) {
      disposeCanopyFadeMaterials(template.fade); template.geometry.dispose(); template.baked.geometry.dispose()
      template.baked.texture.dispose(); template.surface.dispose(); template.billboard.dispose()
    }
  }, [templates])
  useEffect(() => () => { surfaceTexture.dispose() }, [surfaceTexture])
  return <group ref={root}>
    <TreeTrunkColliders trees={trees.trunks} cellSize={512} onPrepared={() => { trunkReadyFor.current = trees }} />
    {resources.flatMap((r, species) => r.batches.map(({ group }, i) => <primitive key={species + ':' + i} object={group} />))}
  </group>
}

const Forest = ({ points, terrainWoodlandMaterial, shrubSurface }: { points: readonly RoadPoint[]; terrainWoodlandMaterial: Material; shrubSurface: DataTexture }) => {
  const billboardCamera = useMemo(() => new Vector3(), [])
  useFrame(({ camera }) => { camera.getWorldPosition(billboardCamera) }, -11)
  const forestPlacements = useMemo(() => {
    const routeSegmentIndex = createTreeClearanceRouteIndex(points)
    const utilityLayout = createWindowedUtilityLayout(points)
    const parkingLayout = getSummitParkingLayout(points)
    const museumSign = OBSERVED_THEATRE_MUSEUM_SIGN
    const museumFrame = getRouteFrame(points, museumSign.distanceMeters)
    const museumX = museumFrame.point.x + museumFrame.normal.x * museumSign.lateralOffsetMeters * museumSign.side
    const museumZ = museumFrame.point.z + museumFrame.normal.z * museumSign.lateralOffsetMeters * museumSign.side
    const isClearOfMuseumSign = (x: number, z: number, radius: number) =>
      Math.hypot(x - museumX, z - museumZ) > museumSign.widthMeters / 2 + radius
    const trees: Array<{ position: [number, number, number]; scale: number; crownWidthFactor?: number; heightDm?: number; heightConfidence?: number; species: 'conifer' | 'broadleaf'; foliageHue: number; foliageLightness: number; canopyTint?: number; woodland?: boolean }> = []
    const shrubs: Array<{ position: [number, number, number]; scale: [number, number, number] }> = []
    const forestPoints = points.filter((point) => point.distanceMeters % WORLD_CONFIG.forestSpacingMeters === 0)

    const variation = (distanceMeters: number, side: number, row: number, salt: number) => {
      const value = Math.sin(distanceMeters * 0.127 + side * 78.233 + row * 37.719 + salt * 17.11) * 43758.5453
      return value - Math.floor(value)
    }

    forestPoints.forEach((point) => {
      const sourceIndex = points.indexOf(point)
      const normal = getRouteNormal(points, sourceIndex)
      const previous = points[Math.max(0, sourceIndex - 1)]
      const next = points[Math.min(points.length - 1, sourceIndex + 1)]
      const tangentLength = Math.hypot(next.x - previous.x, next.z - previous.z) || 1
      const tangent = {
        x: (next.x - previous.x) / tangentLength,
        z: (next.z - previous.z) / tangentLength,
      }

      for (const side of [-1, 1]) {
        // 画像照合範囲では、後段で樹冠候補から配置する。
        for (const row of isAerialCanopyCovered(point.distanceMeters) ? [] : [0, 1]) {
          const longitudinal = (variation(point.distanceMeters, side, row, 1) - 0.5) * (row === 0 ? 18 : 30)
          const lateral = (row === 0 ? 8 : 16) + variation(point.distanceMeters, side, row, 2) * (row === 0 ? 4 : 8)
          const x = point.x + normal.x * lateral * side + tangent.x * longitudinal
          const z = point.z + normal.z * lateral * side + tangent.z * longitudinal
          const ground = getTerrainHeight(x, z, points, routeSegmentIndex)
          const scale = row === 0
            ? 1.6 + variation(point.distanceMeters, side, row, 3) * 0.9
            : 2.1 + variation(point.distanceMeters, side, row, 3) * 1.2
          const mapped = getVegetationKind(x, z)
          // 茶畑・竹林・果樹園・市街地は専用の表現または地表を使用する。
          if (isNearNonForestVegetation(x, z, scale * 0.6)) continue
          // 道路までの樹冠余裕を確保し、山頂駐車場の舗装範囲からも樹木を除く。
          if (shouldKeepForestTree(x, z, scale, points, routeSegmentIndex, parkingLayout)
            && !isNearMappedBuilding(x, z, scale * 1.2)
            && isClearOfMuseumSign(x, z, scale * 1.2)
            && isTreeClearOfUtilityLines(x, ground.height, z, scale, utilityLayout)) {
            trees.push({
              position: [x, getTerrainPlacementHeight(x, z, points, routeSegmentIndex, ground), z],
              scale,
              species: mapped === 'C' ? 'conifer' : mapped === 'F' ? 'broadleaf'
                : variation(point.distanceMeters, side, row, 4) > 0.48 ? 'conifer' : 'broadleaf',
              foliageHue: variation(point.distanceMeters, side, row, 10),
              foliageLightness: variation(point.distanceMeters, side, row, 11),
            })
          }
        }

        if (point.distanceMeters % WORLD_CONFIG.shrubSpacingMeters !== 0) continue
        for (const shrubIndex of [0, 1, 2]) {
          const longitudinal = (shrubIndex - 1) * 4 + (variation(point.distanceMeters, side, shrubIndex, 5) - 0.5) * 3
          const lateral = 7 + shrubIndex * 1.6 + variation(point.distanceMeters, side, shrubIndex, 6) * 1.2
          const x = point.x + normal.x * lateral * side + tangent.x * longitudinal
          const z = point.z + normal.z * lateral * side + tangent.z * longitudinal
          const ground = getTerrainHeight(x, z, points, routeSegmentIndex)
          const scaleX = 0.8 + variation(point.distanceMeters, side, shrubIndex, 7) * 0.6
          if (!isNearNonForestVegetation(x, z, scaleX)
            && !isNearMappedRoadArea(x, z, 0.3) && !isNearMappedBuilding(x, z, scaleX) && !isNearRoadsideParking(x, z, scaleX)
            && !isNearRoadsidePullout(x, z, scaleX) && !isNearRoadVerge(x, z, scaleX)
            && !isInsideSummitParkingFootprint(x, z, parkingLayout, scaleX)
            && !isInsideDigitalTowerSite(x, z, scaleX)
            && isClearOfMuseumSign(x, z, scaleX)) {
            shrubs.push({
              position: [x, getTerrainPlacementHeight(x, z, points, routeSegmentIndex, ground) - 0.2, z],
              scale: [scaleX, 0.65 + variation(point.distanceMeters, side, shrubIndex, 8) * 0.45, 0.8 + variation(point.distanceMeters, side, shrubIndex, 9) * 0.6],
            })
          }
        }
      }
    })

    const aerialTrees = createAerialCanopyTrees((x, z, scale) =>
      shouldKeepForestTree(x, z, scale, points, routeSegmentIndex, parkingLayout, true)
      && !isNearMappedBuilding(x, z, scale * 1.2) && isClearOfMuseumSign(x, z, scale * 1.2))
    for (const tree of aerialTrees) {
      const ground = getTerrainHeight(tree.x, tree.z, points, routeSegmentIndex)
      const height = getTerrainPlacementHeight(tree.x, tree.z, points, routeSegmentIndex, ground)
      if (!isTreeClearOfUtilityLines(tree.x, height, tree.z, tree.scale, utilityLayout,
        tree.scale * Math.max(1, tree.crownWidthFactor), getCanopyTreeHeightScale(tree.scale * 1.23, tree.species, tree.heightDm, tree.heightConfidence),
        getCanopyTreeHeightScale(tree.scale * 0.82, tree.species, tree.heightDm, tree.heightConfidence))) continue
      trees.push({ position: [tree.x, height, tree.z], scale: tree.scale, crownWidthFactor: tree.crownWidthFactor, species: tree.species,
        heightDm: tree.heightDm, heightConfidence: tree.heightConfidence, canopyTint: tree.canopyTint,
        foliageHue: tree.foliageHue, foliageLightness: tree.foliageLightness })
    }

    const outerTrees = createOuterCanopyTrees((x, z, scale) =>
      shouldKeepForestTree(x, z, scale, points, routeSegmentIndex, parkingLayout)
      && !isNearMappedBuilding(x, z, scale * 1.2) && isClearOfMuseumSign(x, z, scale * 1.2))
    const outerInfill: ForestInfillTree[] = []
    for (const tree of outerTrees) {
      const ground = getTerrainHeight(tree.x, tree.z, points, routeSegmentIndex)
      const height = getTerrainPlacementHeight(tree.x, tree.z, points, routeSegmentIndex, ground)
      const verticalScale = getCanopyTreeHeightScale(tree.scale, tree.species, tree.heightDm, tree.heightConfidence)
      if (!isTreeClearOfUtilityLines(tree.x, height, tree.z, tree.scale, utilityLayout,
        tree.scale * Math.max(1, tree.crownWidthFactor), verticalScale)) continue
      outerInfill.push({ x: tree.x, y: height, z: tree.z, species: tree.species,
        scale: getCanopyTreeScale(tree.scale, tree.crownWidthFactor, 1, 0.83 + tree.foliageHue * 0.17, verticalScale / tree.scale),
        yaw: tree.foliageHue * Math.PI * 2, shade: 0.8 + tree.foliageLightness * 0.2, near: true, canopyTint: tree.canopyTint })
    }

    const woodland = createWoodlandTrees(points, routeSegmentIndex,
      [...trees.map(({ position }) => ({ x: position[0], z: position[2] })), ...outerInfill],
      (x, z, scale) => shouldKeepForestTree(x, z, scale, points, routeSegmentIndex, parkingLayout)
        && !isNearMappedBuilding(x, z, scale * 1.2)
        && isClearOfMuseumSign(x, z, scale * 1.2))
    for (const tree of woodland) {
      const ground = getTerrainHeight(tree.x, tree.z, points, routeSegmentIndex)
      const height = getTerrainPlacementHeight(tree.x, tree.z, points, routeSegmentIndex, ground)
      if (!isTreeClearOfUtilityLines(tree.x, height, tree.z, tree.scale, utilityLayout)) continue
      trees.push({ position: [tree.x, height, tree.z], scale: tree.scale, species: tree.species, woodland: true,
        foliageHue: tree.foliageHue, foliageLightness: tree.foliageLightness })
    }
    const treePositions = [...trees.map(({ position }) => ({ x: position[0], z: position[2] })),
      ...outerInfill.map(({ x, z }) => ({ x, z }))]
    const infill = createForestInfill(points, routeSegmentIndex, treePositions,
      (x, y, z, scale) => shouldKeepForestTree(x, z, scale, points, routeSegmentIndex, parkingLayout)
        && !isNearMappedBuilding(x, z, scale * 1.2)
        && isTreeClearOfUtilityLines(x, y, z, scale, utilityLayout))
    const distantTrees = infill.filter((tree) => !tree.near)
    const terrainWoodland = createTerrainWoodland(points, routeSegmentIndex, [...treePositions, ...distantTrees], (x, y, z, radius) =>
      shouldKeepForestTree(x, z, radius, points, routeSegmentIndex, parkingLayout)
      && !isNearMappedBuilding(x, z, radius) && isClearOfMuseumSign(x, z, radius)
      && isTreeClearOfUtilityLines(x, y, z, radius, utilityLayout))
    const nearTrees = [...outerInfill, ...infill.filter((tree) => tree.near)]
    for (const tree of infill) {
      if (!tree.near) continue
      treePositions.push({ x: tree.x, z: tree.z })
    }
    const getUnderstoryGround = (x: number, z: number, scale: number) => {
      const ground = getTerrainHeight(x, z, points, routeSegmentIndex)
      if (ground.distanceToRoad <= getRoadSurfaceWidthAtDistance(ground.distanceMeters) / 2 + scale * 0.75 + 0.2
        || isNearMappedRoadArea(x, z, scale * 0.3)
        || isNearMappedBuilding(x, z, scale)
        || isNearRoadsideParking(x, z, scale) || isNearRoadsidePullout(x, z, scale) || isNearRoadVerge(x, z, scale)
        || isInsideSummitParkingFootprint(x, z, parkingLayout, scale)
        || isInsideDigitalTowerSite(x, z, scale)
        || !isClearOfMuseumSign(x, z, scale)) return null
      return getTerrainPlacementHeight(x, z, points, routeSegmentIndex, ground)
    }
    const roadsideGrass = createRoadsideGrass(points, routeSegmentIndex, (x, z, radius) =>
      !isNearMappedBuilding(x, z, radius) && !isNearRoadsideParking(x, z, radius) && !isNearRoadsidePullout(x, z, radius)
      && !isNearRoadVerge(x, z, radius)
      && !isInsideSummitParkingFootprint(x, z, parkingLayout, radius)
      && !isInsideDigitalTowerSite(x, z, radius) && isClearOfMuseumSign(x, z, radius))
    const understory = createForestUnderstory(treePositions, getUnderstoryGround)
    const forestGrass = createForestGrassPatches(treePositions, getUnderstoryGround)
    const hillsideGrass = createHillsideGrassPatches(points, routeSegmentIndex, getUnderstoryGround,
      (x, z) => !isNearNonForestVegetation(x, z, 0.5))
    // 徒歩・フライ視点から見える道路周辺の広葉樹を優先する。
    const leafTrees = [
      ...trees.filter(t => t.species === 'broadleaf').map(t => ({ x: t.position[0], z: t.position[2] })),
      ...nearTrees.filter(t => t.species === 'broadleaf'),
    ].filter(t => getNearestRouteProjection(t.x, t.z, points, routeSegmentIndex).nearestDistance < 45)
    const forestLeaves = createForestLeafPatches(leafTrees, getUnderstoryGround)
    const treeCells = new Map<string, { x: number; z: number }[]>()
    for (const tree of treePositions) {
      const key = `${Math.floor(tree.x / 8)}:${Math.floor(tree.z / 8)}`
      const entries = treeCells.get(key) ?? []
      entries.push(tree); treeCells.set(key, entries)
    }
    const cultivated = createCultivatedPlants(points, routeSegmentIndex, (x, y, z, radius) => {
      if (!shouldKeepForestTree(x, z, radius, points, routeSegmentIndex, parkingLayout)
        || isNearMappedBuilding(x, z, radius) || !isClearOfMuseumSign(x, z, radius)
        || !isTreeClearOfUtilityLines(x, y, z, radius, utilityLayout)) return false
      const cx = Math.floor(x / 8), cz = Math.floor(z / 8)
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
        if ((treeCells.get(`${i}:${j}`) ?? []).some(t => Math.hypot(t.x - x, t.z - z) < radius + 0.6)) return false
      }
      return true
    })
    const contactTrees = [...trees, ...nearTrees.map((tree) => ({
      position: [tree.x, tree.y, tree.z] as [number, number, number], scale: tree.scale[0],
    }))]
    return { trees, nearTrees, distantTrees, terrainWoodland, contactTrees, shrubs, roadsideGrass, understory, forestGrass, hillsideGrass, forestLeaves, cultivated }
  }, [points])
  const barkTexture = useMemo(createBarkTexture, [])
  const broadleafSprayTexture = useMemo(createBroadleafSprayTexture, [])
  const coniferSprayTexture = useMemo(createConiferSprayTexture, [])
  const needleTexture = useMemo(createNeedleTexture, [])
  const teaTexture = useMemo(createTeaLeafTexture, [])
  const teaMaterial = useMemo(() => new MeshStandardMaterial({
    map: teaTexture, vertexColors: true, roughness: 0.92, side: DoubleSide,
    emissive: '#253015', emissiveIntensity: 0.18,
  }), [teaTexture])
  const teaHedgeMaterial = useMemo(() => new MeshStandardMaterial({
    map: teaTexture, bumpMap: teaTexture, bumpScale: 0.006,
    vertexColors: true, roughness: 0.72, side: DoubleSide,
    emissive: '#25351a', emissiveIntensity: 0.16,
  }), [teaTexture])
  const teaGeometry = useMemo(createTeaHedgeGeometry, [])
  const teaSprigGeometry = useMemo(createTeaSprigGeometry, [])
  const teaSprigMaterial = useMemo(() => new MeshStandardMaterial({
    vertexColors: true, roughness: 0.53, side: DoubleSide,
  }), [])
  const bambooGeometry = useMemo(createBambooGeometry, [])
  const mappedShrubGeometry = useMemo(createMappedShrubGeometry, [])
  const orchardNear = useMemo(() => createOrchardTreeGeometry(), [])
  const orchardFar = useMemo(() => createOrchardTreeGeometry(true), [])
  const orchardSprigs = useMemo(() => {
    const geometry = createDetailedBroadleafCanopyGeometry()
    geometry.scale(1.25, 0.79, 1.25)
    geometry.translate(0, 0.20, 0)
    return geometry
  }, [])
  const trunkGeometry = useMemo(() => createTreeWoodGeometry(false), [])
  const broadleafWoodGeometry = useMemo(() => createTreeWoodGeometry(true), [])
  const detailedTrunkGeometry = useMemo(() => createTreeWoodGeometry(false, false, true), [])
  const detailedBroadleafWoodGeometry = useMemo(() => createTreeWoodGeometry(true, false, true), [])
  const distantTrunkGeometry = useMemo(() => createTreeWoodGeometry(false, true), [])
  const distantBroadleafWoodGeometry = useMemo(() => createTreeWoodGeometry(true, true), [])
  const canopyGeometry = useMemo(createDetailedConiferCanopyGeometry, [])
  const mediumConiferGeometry = useMemo(() => createDetailedConiferCanopyGeometry(true), [])
  const pineGeometry = useMemo(() => createPineCanopyGeometry(), [])
  const mediumPineGeometry = useMemo(() => createPineCanopyGeometry(true), [])
  useEffect(() => () => {
    mediumConiferGeometry.dispose()
    pineGeometry.dispose()
    mediumPineGeometry.dispose()
  }, [mediumConiferGeometry, pineGeometry, mediumPineGeometry])
  const mediumBroadleafGeometry = useMemo(createMediumBroadleafCanopyGeometry, [])
  const detailedBroadleafGeometry = useMemo(createDetailedBroadleafCanopyGeometry, [])
  const woodlandCanopyGeometry = useMemo(() => createConiferCanopyGeometry(true), [])
  const shrubGeometry = useMemo(createRoadsideShrubGeometry, [])
  const distantShrubGeometry = useMemo(createDistantRoadsideShrubGeometry, [])
  const roadsideGrassGeometry = useMemo(() => createRoadsideGrassGeometry(), [])
  const distantRoadsideGrassGeometry = useMemo(() => createRoadsideGrassGeometry(true), [])
  const fernGeometry = useMemo(() => createFernGeometry(), [])
  const distantFernGeometry = useMemo(() => createFernGeometry(true), [])
  const forestGrassGeometry = useMemo(() => createForestGrassGeometry(), [])
  const distantForestGrassGeometry = useMemo(() => createForestGrassGeometry(true), [])
  const forestLeafGeometry = useMemo(() => createForestLeafPatchGeometry(), [])
  const distantForestLeafGeometry = useMemo(() => createForestLeafPatchGeometry(true), [])
  const barkMaterial = useMemo(() => new MeshStandardMaterial({
    map: barkTexture, bumpMap: barkTexture, bumpScale: 0.018, roughness: 1,
  }), [barkTexture])
  const detailedBroadleafMaterial = useMemo(() => new MeshStandardMaterial({
    map: broadleafSprayTexture, bumpMap: broadleafSprayTexture, bumpScale: 0.008,
    vertexColors: true, roughness: 0.92, side: DoubleSide, alphaTest: 0.42,
  }), [broadleafSprayTexture])
  const mediumBroadleafMaterial = useMemo(() => new MeshStandardMaterial({
    map: broadleafSprayTexture, vertexColors: true, roughness: 0.95, side: DoubleSide, alphaTest: 0.28,
  }), [broadleafSprayTexture])
  const needleMaterial = useMemo(() => new MeshStandardMaterial({ map: needleTexture, vertexColors: true, roughness: 1 }), [needleTexture])
  const coniferSprayMaterial = useMemo(() => new MeshStandardMaterial({
    map: coniferSprayTexture, vertexColors: true, roughness: 1, side: DoubleSide, alphaTest: 0.32,
  }), [coniferSprayTexture])
  const shrubMaterial = useMemo(() => new MeshStandardMaterial({
    map: shrubSurface, vertexColors: true, roughness: 1, side: DoubleSide, alphaTest: 0.36,
  }), [shrubSurface])
  const groundCoverMaterial = useMemo(
    () => new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }),
    [],
  )
  const treeMatrices = useMemo(() => forestPlacements.trees.map(({ position, scale, crownWidthFactor = 1, heightDm = 0, heightConfidence = 0, species, foliageHue, foliageLightness, canopyTint, woodland }) => {
    const worldPosition = new Vector3(...position)
    // 幹と樹冠に同じ成長比率を使い、樹形の高さと横幅に個体差を付ける。
    const shapeSample = (seed: number) => {
      const value = Math.sin(position[0] * 0.073 + position[2] * 0.091 + seed * 19.17) * 43758.5453
      return value - Math.floor(value)
    }
    const verticalScale = getCanopyTreeHeightScale(scale * (0.82 + shapeSample(2) * 0.41), species, heightDm, heightConfidence)
    const treeScale = new Vector3(...getCanopyTreeScale(scale, crownWidthFactor,
      0.90 + shapeSample(1) * 0.10, 0.80 + shapeSample(3) * 0.20, verticalScale / scale))
    const rotation = getTreeGrowthRotation(position[0], position[2], foliageHue * Math.PI * 2, species,
      treeScale.y * (species === 'broadleaf' ? 3.30 : 4.08))
    const treeMatrix = new Matrix4().compose(worldPosition, rotation, treeScale)
    const broadleaf = species === 'broadleaf'
    const community = getForestCommunity(position[0], position[2])
    const canopyColor = getForestCanopyColor(community, species, foliageHue, foliageLightness, canopyTint)
    return {
      canopyColor,
      pine: !broadleaf && community === 'pine',
      woodland: !!woodland,
      trunk: treeMatrix,
      coniferCanopy: broadleaf ? null : treeMatrix,
      broadleafCanopy: broadleaf ? treeMatrix : null,
    }
  }), [forestPlacements])
  const treeInstances = useMemo(() => ({
    coniferTrunks: treeMatrices.flatMap(({ trunk, coniferCanopy }) => coniferCanopy ? [{ matrix: trunk }] : []),
    broadleafTrunks: treeMatrices.flatMap(({ trunk, broadleafCanopy }) => broadleafCanopy ? [{ matrix: trunk }] : []),
    pineCanopies: treeMatrices.flatMap(({ coniferCanopy, canopyColor, pine }) => coniferCanopy && pine ? [{ matrix: coniferCanopy, color: canopyColor }] : []),
    coniferCanopies: treeMatrices.flatMap(({ coniferCanopy, canopyColor, woodland, pine }) => coniferCanopy && !woodland && !pine ? [{ matrix: coniferCanopy, color: canopyColor }] : []),
    broadleafCanopies: treeMatrices.flatMap(({ broadleafCanopy, canopyColor, woodland }) => broadleafCanopy && !woodland ? [{ matrix: broadleafCanopy, color: canopyColor }] : []),
    woodlandConifers: treeMatrices.flatMap(({ coniferCanopy, canopyColor, woodland, pine }) => coniferCanopy && woodland && !pine ? [{ matrix: coniferCanopy, color: canopyColor }] : []),
    woodlandBroadleaves: treeMatrices.flatMap(({ broadleafCanopy, canopyColor, woodland }) => broadleafCanopy && woodland ? [{ matrix: broadleafCanopy, color: canopyColor }] : []),
  }), [treeMatrices])
  const distantBroadleaves = useMemo(() => Array.from({ length: DISTANT_BROADLEAF_VARIANT_COUNT },
    (_, variant) => createDistantWoodlandGeometry('broadleaf', variant)), [])
  const distantConifer = useMemo(() => createDistantWoodlandGeometry('conifer'), [])
  const distantPine = useMemo(() => {
    const pine = createDistantPineCanopyGeometry(), bark = new Color('#554335'), needle = new Color('#435e35')
    const geometry = mergeColoredTreeGeometry([
      { geometry: pine, tint: [needle.r, needle.g, needle.b] },
      { geometry: distantTrunkGeometry, tint: [bark.r, bark.g, bark.b] },
    ])
    pine.dispose()
    return geometry
  }, [distantTrunkGeometry])
  const distantWoodlandTexture = useMemo(createDistantWoodlandTexture, [])
  const distantWoodlandMaterial = useMemo(() => new MeshStandardMaterial({
    map: distantWoodlandTexture, vertexColors: true, roughness: 1, side: DoubleSide,
  }), [distantWoodlandTexture])
  const treeBillboards = useMemo(() => {
    const bark = new Color('#554335'), needle = new Color('#435e35'), broadleaf = new Color('#526c3d')
    const barkTint = [bark.r, bark.g, bark.b] as const, needleTint = [needle.r, needle.g, needle.b] as const
    const broadleafTint = [broadleaf.r, broadleaf.g, broadleaf.b] as const
    const leafMask = readBillboardMask(broadleafSprayTexture, 0.28), needleMask = readBillboardMask(coniferSprayTexture, 0.32)
    const make = (sources: Parameters<typeof bakeTreeBillboard>[0], untintBark = false) => {
      const { geometry, texture } = bakeTreeBillboard(sources)
      return { geometry, texture, material: createTreeBillboardMaterial(texture, billboardCamera, untintBark) }
    }
    const conifer = [{ geometry: mediumConiferGeometry, mask: needleMask }, { geometry: distantTrunkGeometry, tint: barkTint }]
    const pine = [{ geometry: mediumPineGeometry, mask: needleMask }, { geometry: distantTrunkGeometry, tint: barkTint }]
    const leaf = [{ geometry: mediumBroadleafGeometry, mask: leafMask }, { geometry: distantBroadleafWoodGeometry, tint: barkTint }]
    // 遠景区画にも枝葉の輪郭を残し、樹形の向きと幅を個体ごとに変える。
    const fullBroadleaf = Array.from({ length: DISTANT_BROADLEAF_VARIANT_COUNT }, (_, variant) => {
      const shape = mediumBroadleafGeometry.clone().rotateY(variant * 0.87).scale(1 + variant * 0.035, 1, 1 - variant * 0.025)
      const result = make([{ geometry: shape, mask: leafMask, tint: broadleafTint }, { geometry: distantBroadleafWoodGeometry, tint: barkTint }])
      shape.dispose()
      return result
    })
    return {
      conifer: make(conifer, true), pine: make(pine, true), broadleaf: make(leaf, true), fullBroadleaf,
      fullConifer: make([{ geometry: mediumConiferGeometry, mask: needleMask, tint: needleTint }, conifer[1]]),
      fullPine: make([{ geometry: mediumPineGeometry, mask: needleMask, tint: needleTint }, pine[1]]),
    }
  }, [billboardCamera, mediumConiferGeometry, mediumPineGeometry, mediumBroadleafGeometry, distantTrunkGeometry,
    distantBroadleafWoodGeometry, broadleafSprayTexture, coniferSprayTexture])
  useEffect(() => () => {
    for (const { geometry, texture, material } of [
      treeBillboards.conifer, treeBillboards.pine, treeBillboards.broadleaf,
      ...treeBillboards.fullBroadleaf, treeBillboards.fullConifer, treeBillboards.fullPine,
    ]) { geometry.dispose(); texture.dispose(); material.dispose() }
  }, [treeBillboards])
  const distantInstances = useMemo(() => {
    const broadleaf: SpatialInstance[][] = Array.from({ length: DISTANT_BROADLEAF_VARIANT_COUNT }, () => [])
    const conifer: SpatialInstance[] = [], pine: SpatialInstance[] = []
    for (const tree of forestPlacements.distantTrees) {
      const matrix = new Matrix4().compose(new Vector3(tree.x, tree.y, tree.z),
        getTreeGrowthRotation(tree.x, tree.z, tree.yaw, tree.species, tree.scale[1] * (tree.species === 'broadleaf' ? 3.30 : 4.08)),
        new Vector3(...tree.scale))
      const entry = { matrix, color: getDistantForestTint(getForestCommunity(tree.x, tree.z), tree.shade) }
      if (tree.species === 'broadleaf') broadleaf[getDistantBroadleafVariant(tree.x, tree.z)].push(entry)
      else (getForestCommunity(tree.x, tree.z) === 'pine' ? pine : conifer).push(entry)
    }
    return { broadleaf, conifer, pine }
  }, [forestPlacements])
  const nearInfillInstances = useMemo(() => {
    const broadleaf: SpatialInstance[] = [], conifer: SpatialInstance[] = [], pine: SpatialInstance[] = [], canopyConifer: SpatialInstance[] = []
    for (const tree of forestPlacements.nearTrees) {
      const matrix = new Matrix4().compose(new Vector3(tree.x, tree.y, tree.z),
        getTreeGrowthRotation(tree.x, tree.z, tree.yaw, tree.species, tree.scale[1] * (tree.species === 'broadleaf' ? 3.30 : 4.08)),
        new Vector3(...tree.scale))
      const hue = tree.yaw / (Math.PI * 2), lightness = (tree.shade - 0.8) / 0.2
      const community = getForestCommunity(tree.x, tree.z)
      const color = getForestCanopyColor(community, tree.species, hue, lightness, tree.canopyTint)
      const entries = tree.species === 'broadleaf' ? broadleaf : conifer
      entries.push({ matrix, color })
      if (tree.species === 'conifer') (community === 'pine' ? pine : canopyConifer).push({ matrix, color })
    }
    return { broadleaf, conifer, pine, canopyConifer }
  }, [forestPlacements])
  const trunkColliders = useMemo(() => [
    ...treeMatrices.map(({ trunk }): TreeTrunkInstance => ({ matrix: trunk, kind: 'tree' })),
    ...[...nearInfillInstances.broadleaf, ...nearInfillInstances.conifer]
      .map(({ matrix }): TreeTrunkInstance => ({ matrix, kind: 'tree' })),
    ...[...distantInstances.broadleaf.flat(), ...distantInstances.conifer]
      .map(({ matrix }): TreeTrunkInstance => ({ matrix, kind: 'distant' })),
  ], [treeMatrices, nearInfillInstances, distantInstances])
  const cultivatedInstances = useMemo(() => {
    const tea: SpatialInstance[] = [], bamboo: SpatialInstance[] = [], shrub: SpatialInstance[] = [], orchard: SpatialInstance[] = []
    const teaSprigs: SpatialInstance[] = []
    const reverseSprigs = new Matrix4().makeRotationY(Math.PI)
    for (const plant of forestPlacements.cultivated) {
      const rotation = new Quaternion().setFromEuler(new Euler(0, -plant.angle, plant.slope, 'YXZ'))
      const matrix = plant.kind === 'tea' ? getTeaHedgeMatrix(plant)
        : new Matrix4().compose(new Vector3(plant.x, plant.y, plant.z), rotation, new Vector3(plant.scale, plant.scale, plant.scale))
      const entry = { matrix, color: new Color().setRGB(plant.shade, plant.shade, plant.shade) }
      ;(plant.kind === 'tea' ? tea : plant.kind === 'bamboo' ? bamboo : plant.kind === 'orchard' ? orchard : shrub).push(entry)
      if (plant.kind === 'tea') {
        // 剪定面の形を保ったまま、共有した葉の向きを区間ごとに変える。
        const reverse = Math.abs(Math.floor(plant.x * 13) + Math.floor(plant.z * 17)) % 2 === 0
        teaSprigs.push({ ...entry, matrix: reverse ? matrix.clone().multiply(reverseSprigs) : matrix })
      }
    }
    return { tea, teaSprigs, bamboo, shrub, orchard }
  }, [forestPlacements])
  const shrubInstances = useMemo(() => forestPlacements.shrubs.map(({ position, scale }) => {
    const yaw = Math.sin(position[0] * 0.73 + position[2] * 0.37) * Math.PI
    return { matrix: new Matrix4().compose(new Vector3(...position),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(...scale)) }
  }), [forestPlacements])
  const roadsideGrassInstances = useMemo(() => forestPlacements.roadsideGrass.map(({ x, y, z, scale, heightScale, yaw, shade }) => ({
    matrix: new Matrix4().compose(new Vector3(x, y, z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(scale, scale * heightScale, scale)),
    color: new Color().setRGB(shade, shade, shade),
  })), [forestPlacements])
  const understoryInstances = useMemo(() => forestPlacements.understory.map(({ x, y, z, scale, yaw, shade }) => ({
    matrix: new Matrix4().compose(new Vector3(x, y, z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(scale, scale, scale)),
    color: new Color().setRGB(shade, shade, shade),
  })), [forestPlacements])
  const forestGrassInstances = useMemo(() => forestPlacements.forestGrass.map(({ x, y, z, scale, yaw, shade }) => ({
    matrix: new Matrix4().compose(new Vector3(x, y, z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(scale, scale, scale)),
    color: new Color().setRGB(shade, shade, shade),
  })), [forestPlacements])
  const hillsideGrassInstances = useMemo(() => forestPlacements.hillsideGrass.map(patch => ({
    matrix: getHillsideGrassMatrix(patch), color: new Color().setRGB(patch.shade, patch.shade, patch.shade),
  })), [forestPlacements])
  const forestLeafInstances = useMemo(() => forestPlacements.forestLeaves.map(patch => ({
    matrix: getForestLeafPatchMatrix(patch), color: new Color().setRGB(patch.shade, patch.shade, patch.shade),
  })), [forestPlacements])

  useEffect(() => () => {
    distantBroadleaves.forEach(geometry => geometry.dispose())
    distantConifer.dispose(); distantPine.dispose(); distantWoodlandTexture.dispose(); distantWoodlandMaterial.dispose()
    barkTexture.dispose()
    broadleafSprayTexture.dispose()
    coniferSprayTexture.dispose()
    needleTexture.dispose()
    trunkGeometry.dispose()
    broadleafWoodGeometry.dispose()
    detailedTrunkGeometry.dispose()
    detailedBroadleafWoodGeometry.dispose()
    distantTrunkGeometry.dispose()
    distantBroadleafWoodGeometry.dispose()
    canopyGeometry.dispose()
    mediumBroadleafGeometry.dispose()
    detailedBroadleafGeometry.dispose()
    woodlandCanopyGeometry.dispose()
    shrubGeometry.dispose()
    distantShrubGeometry.dispose()
    roadsideGrassGeometry.dispose()
    distantRoadsideGrassGeometry.dispose()
    fernGeometry.dispose()
    distantFernGeometry.dispose()
    teaMaterial.dispose()
    teaHedgeMaterial.dispose()
    teaTexture.dispose()
    teaGeometry.dispose()
    teaSprigGeometry.dispose()
    teaSprigMaterial.dispose()
    bambooGeometry.dispose()
    mappedShrubGeometry.dispose()
    orchardNear.dispose()
    orchardFar.dispose()
    orchardSprigs.dispose()
    forestGrassGeometry.dispose()
    distantForestGrassGeometry.dispose()
    forestLeafGeometry.dispose()
    distantForestLeafGeometry.dispose()
    barkMaterial.dispose()
    detailedBroadleafMaterial.dispose()
    mediumBroadleafMaterial.dispose()
    needleMaterial.dispose()
    coniferSprayMaterial.dispose()
    shrubMaterial.dispose()
    groundCoverMaterial.dispose()
  }, [distantBroadleaves, distantConifer, distantPine, distantWoodlandTexture, distantWoodlandMaterial, teaMaterial, teaHedgeMaterial, teaTexture, teaGeometry, teaSprigGeometry, teaSprigMaterial, bambooGeometry, mappedShrubGeometry, orchardNear, orchardFar, orchardSprigs, barkTexture, broadleafSprayTexture, coniferSprayTexture, needleTexture, trunkGeometry, broadleafWoodGeometry, detailedTrunkGeometry, detailedBroadleafWoodGeometry, distantTrunkGeometry, distantBroadleafWoodGeometry, canopyGeometry, detailedBroadleafGeometry, mediumBroadleafGeometry, woodlandCanopyGeometry, shrubGeometry, distantShrubGeometry, roadsideGrassGeometry, distantRoadsideGrassGeometry, fernGeometry, distantFernGeometry, forestGrassGeometry, distantForestGrassGeometry, forestLeafGeometry, distantForestLeafGeometry, barkMaterial, detailedBroadleafMaterial, mediumBroadleafMaterial, needleMaterial, coniferSprayMaterial, shrubMaterial, groundCoverMaterial])

  return (
    <>
      <ForestContactShadows trees={forestPlacements.contactTrees} points={points} />
      <TreeTrunkColliders trees={trunkColliders} />
      <WoodlandInstances instances={forestPlacements.terrainWoodland} material={terrainWoodlandMaterial} />
      <SpatialInstances instances={cultivatedInstances.tea} geometry={teaGeometry} material={teaHedgeMaterial}
        maxDistance={240} cellSize={64} castShadow={false} />
      <SpatialInstances instances={cultivatedInstances.teaSprigs} geometry={teaSprigGeometry} material={teaSprigMaterial}
        maxDistance={14} cellSize={16} castShadow={false} />
      <SpatialInstances instances={cultivatedInstances.orchard} geometry={orchardSprigs} material={detailedBroadleafMaterial}
        maxDistance={18} cellSize={16} castShadow={false} />
      <CanopyInstances instances={cultivatedInstances.orchard} nearGeometry={orchardNear} farGeometry={orchardFar}
        material={teaMaterial} castShadow={false} nearDistance={40} cellSize={64} individualDistance />
      <SpatialInstances instances={cultivatedInstances.shrub} geometry={mappedShrubGeometry} material={groundCoverMaterial}
        maxDistance={180} cellSize={64} castShadow={false} />
      <SpatialInstances instances={cultivatedInstances.bamboo} geometry={bambooGeometry} material={groundCoverMaterial}
        maxDistance={300} cellSize={64} castShadow={false} />
      <CanopyInstances instances={nearInfillInstances.broadleaf} nearGeometry={mediumBroadleafGeometry}
        farGeometry={treeBillboards.broadleaf.geometry} material={mediumBroadleafMaterial} farMaterial={treeBillboards.broadleaf.material} castShadow={false} receiveShadow={false}
        anchorHeight={2.6} nearDistance={65} maxDistance={DISTANT_WOODLAND_DRAW_DISTANCE} cellSize={FOREST_RENDER_CELL_METERS} individualDistance />
      <CanopyInstances instances={nearInfillInstances.pine} nearGeometry={mediumPineGeometry}
        detailedGeometry={pineGeometry} farGeometry={treeBillboards.pine.geometry} material={coniferSprayMaterial}
        farMaterial={treeBillboards.pine.material} castShadow={false} receiveShadow={false}
        nearDistance={65} maxDistance={DISTANT_WOODLAND_DRAW_DISTANCE} cellSize={FOREST_RENDER_CELL_METERS} individualDistance />
      <CanopyInstances instances={nearInfillInstances.canopyConifer} nearGeometry={woodlandCanopyGeometry}
        farGeometry={treeBillboards.conifer.geometry} material={needleMaterial} farMaterial={treeBillboards.conifer.material} castShadow={false} receiveShadow={false}
        anchorHeight={2.6} nearDistance={65} maxDistance={DISTANT_WOODLAND_DRAW_DISTANCE} cellSize={FOREST_RENDER_CELL_METERS} individualDistance />
      <CanopyInstances instances={nearInfillInstances.broadleaf} nearGeometry={broadleafWoodGeometry}
        detailedGeometry={detailedBroadleafWoodGeometry}
        farGeometry={distantBroadleafWoodGeometry} material={barkMaterial} nearDistance={40}
        maxDistance={77} endFadeWidth={24} cellSize={NEAR_FOREST_RENDER_CELL_METERS} castShadow={false} individualDistance />
      <CanopyInstances instances={nearInfillInstances.conifer} nearGeometry={trunkGeometry}
        detailedGeometry={detailedTrunkGeometry}
        farGeometry={distantTrunkGeometry} material={barkMaterial} nearDistance={40}
        maxDistance={77} endFadeWidth={24} cellSize={NEAR_FOREST_RENDER_CELL_METERS} castShadow={false} individualDistance />
      {distantBroadleaves.map((geometry, variant) => <CanopyInstances key={variant}
        instances={distantInstances.broadleaf[variant]} nearGeometry={geometry} material={distantWoodlandMaterial}
        farGeometry={treeBillboards.fullBroadleaf[variant].geometry} farMaterial={treeBillboards.fullBroadleaf[variant].material}
        anchorHeight={2.6} maxDistance={DISTANT_WOODLAND_DRAW_DISTANCE} cellSize={384} castShadow={false} individualDistance />)}
      <CanopyInstances instances={distantInstances.conifer} nearGeometry={distantConifer} material={distantWoodlandMaterial}
        farGeometry={treeBillboards.fullConifer.geometry} farMaterial={treeBillboards.fullConifer.material}
        anchorHeight={2.6} maxDistance={DISTANT_WOODLAND_DRAW_DISTANCE} cellSize={384} castShadow={false} individualDistance />
      <CanopyInstances instances={distantInstances.pine} nearGeometry={distantPine} material={distantWoodlandMaterial}
        farGeometry={treeBillboards.fullPine.geometry} farMaterial={treeBillboards.fullPine.material}
        anchorHeight={2.6} maxDistance={DISTANT_WOODLAND_DRAW_DISTANCE} cellSize={384} castShadow={false} individualDistance />
      <CanopyInstances instances={treeInstances.coniferTrunks} nearGeometry={trunkGeometry}
        detailedGeometry={detailedTrunkGeometry}
        farGeometry={distantTrunkGeometry} material={barkMaterial} nearDistance={40} maxDistance={102} endFadeWidth={24} cellSize={FOREST_RENDER_CELL_METERS} individualDistance />
      <CanopyInstances instances={treeInstances.broadleafTrunks} nearGeometry={broadleafWoodGeometry}
        detailedGeometry={detailedBroadleafWoodGeometry}
        farGeometry={distantBroadleafWoodGeometry} material={barkMaterial} nearDistance={40} maxDistance={102} endFadeWidth={24} cellSize={FOREST_RENDER_CELL_METERS} individualDistance />
      <CanopyInstances instances={treeInstances.coniferCanopies} nearGeometry={mediumConiferGeometry}
        detailedGeometry={canopyGeometry} farGeometry={treeBillboards.conifer.geometry} material={coniferSprayMaterial}
        farMaterial={treeBillboards.conifer.material} cellSize={FOREST_RENDER_CELL_METERS} individualDistance />
      <CanopyInstances instances={treeInstances.pineCanopies} nearGeometry={mediumPineGeometry}
        detailedGeometry={pineGeometry} farGeometry={treeBillboards.pine.geometry} material={coniferSprayMaterial}
        farMaterial={treeBillboards.pine.material} cellSize={FOREST_RENDER_CELL_METERS} individualDistance />
      <CanopyInstances instances={treeInstances.broadleafCanopies} nearGeometry={mediumBroadleafGeometry} farGeometry={treeBillboards.broadleaf.geometry} material={mediumBroadleafMaterial} farMaterial={treeBillboards.broadleaf.material} detailedGeometry={detailedBroadleafGeometry} detailedMaterial={detailedBroadleafMaterial} cellSize={FOREST_RENDER_CELL_METERS} individualDistance />
      <CanopyInstances instances={treeInstances.woodlandConifers} nearGeometry={woodlandCanopyGeometry} farGeometry={treeBillboards.conifer.geometry} material={needleMaterial}
        farMaterial={treeBillboards.conifer.material} anchorHeight={2.6} individualDistance />
      <CanopyInstances instances={treeInstances.woodlandBroadleaves} nearGeometry={mediumBroadleafGeometry} farGeometry={treeBillboards.broadleaf.geometry} material={mediumBroadleafMaterial} farMaterial={treeBillboards.broadleaf.material} detailedGeometry={detailedBroadleafGeometry} detailedMaterial={detailedBroadleafMaterial} cellSize={FOREST_RENDER_CELL_METERS} individualDistance />
      <CanopyInstances instances={shrubInstances} nearGeometry={shrubGeometry} farGeometry={distantShrubGeometry}
        material={shrubMaterial} nearDistance={18} cellSize={64} individualDistance />
      <UnderstoryInstances instances={roadsideGrassInstances} near={roadsideGrassGeometry} far={distantRoadsideGrassGeometry}
        material={groundCoverMaterial} cellSize={16} nearDistance={12} endDistance={45} />
      <UnderstoryInstances instances={understoryInstances} near={fernGeometry} far={distantFernGeometry} material={groundCoverMaterial} />
      <UnderstoryInstances instances={forestGrassInstances} near={forestGrassGeometry} far={distantForestGrassGeometry} material={groundCoverMaterial} />
      <UnderstoryInstances instances={hillsideGrassInstances} near={forestGrassGeometry} far={distantForestGrassGeometry}
        material={groundCoverMaterial} cellSize={16} nearDistance={16} endDistance={48} />
      <UnderstoryInstances instances={forestLeafInstances} near={forestLeafGeometry} far={distantForestLeafGeometry}
        material={groundCoverMaterial} cellSize={16} nearDistance={9} endDistance={26} />
    </>
  )
}

const FOREST_RENDER_CELL_METERS = 384
const NEAR_FOREST_RENDER_CELL_METERS = 256

const SPAWN_CLEARANCE_METERS = 0.2

// 道路の衝突面が物理世界へ登録された後に開始地点を公開する。
const ReadySpawnPoint = ({ position, yaw }: { position: [number, number, number]; yaw: number }) => {
  const anchor = useRef<Group>(null)
  const readyRef = useRef(false)
  const stableSteps = useRef(0)
  const [ready, setReady] = useState(false)
  const { world } = useRapier()
  useAfterPhysicsStep(() => {
    if (readyRef.current || !anchor.current) return
    // 物理ステップ中にRapierへRaycastを再入させず、安定した刻みを待つ。
    stableSteps.current = world.timestep <= 1 / 30 ? stableSteps.current + 1 : 0
    if (stableSteps.current >= 12) {
      readyRef.current = true
      setReady(true)
    }
  })
  return <group ref={anchor} position={position}>{ready && <SpawnPoint yaw={yaw} />}</group>
}

const WorldScene: React.FC<LoadedWorldProps> = ({ position = [0, 0, 0], scale = 1, quality = 'auto', benchmarkForestCellSize = 96, benchmarkTerrainBatchSize = 384, benchmarkIzuChunkSize = 40, initialLoadingMode = 'incremental', initialLoadingSliceMs = 4, initialLoadingFocusDistanceMeters, onPrepared }) => {
  useEffect(() => {
    prewarmSummitVirtualFencePaths(ROAD_RENDER_POINTS)
  }, [])
  const budgetGraphics = useMemo(() => usesBudgetGraphics(quality), [quality])
  const gl = useThree(state => state.gl)
  const scene = useThree(state => state.scene)
  const camera = useThree(state => state.camera)
  const setDpr = useThree(state => state.setDpr)
  const initialDpr = useThree(state => state.viewport.initialDpr)
  const qualityRoot = useRef<Group>(null)
  const worldRootRef = useRef<Group | null>(null)
  const sceneryRef = useRef<Group | null>(null)
  const [preparedTerrain, setPreparedTerrain] = useState<PreparedTerrainScene | null>(null)
  const [mobileGraphicsPreparedCenter, setMobileGraphicsPreparedCenter] = useState<number | null>(null)
  const [terrainError, setTerrainError] = useState<Error | null>(null)
  const [mountStage, setMountStage] = useState(0)
  const [sceneVisible, setSceneVisible] = useState(false)
  const [initialTaskRevision, setInitialTaskRevision] = useState(0)
  const [farLandscapeStage, setFarLandscapeStage] = useState(0)
  const [farLandscapeCompiledStage, setFarLandscapeCompiledStage] = useState(0)
  const mobileGraphicsBuild = useRef<Promise<Awaited<ReturnType<typeof prepareMobileGraphicsInSlices>> | null> | null>(null)
  const farLandscapeRoots = useRef<Array<Group | null>>([null, null, null])
  const farLandscapeMobilePrepared = useRef<Array<ReturnType<typeof prepareMobileGraphics> | null>>([null, null, null])
  const mountedWindowCenter = useRef<number | null>(null)
  const pendingMountStageStart = useRef<number | null>(null)
  const defaultFocus = Math.min(ROUTE_LENGTH_METERS, Math.max(0,
    Number.isFinite(initialLoadingFocusDistanceMeters) ? initialLoadingFocusDistanceMeters! : SPAWN_DISTANCE_METERS))
  const [windowRequest, setWindowRequest] = useState({ centerDistanceMeters: defaultFocus, revision: 0,
    requestedAtDistanceMeters: defaultFocus, previousCenterDistanceMeters: defaultFocus })
  const requestedFocus = useRef(defaultFocus)
  const activeFocus = useRef<number | null>(null)
  const initialLoadComplete = useRef(false)
  const loaderPrepared = useRef(false)
  const streamCameraInitialized = useRef(false)
  const firstRejectedStreamCamera = useRef<{ distanceMeters: number; lateralMeters: number } | null>(null)
  const routeIndex = useMemo(() => getRouteSegmentIndex(ROAD_RENDER_POINTS), [])
  const routeCameraPosition = useMemo(() => new Vector3(), [])
  const nextStreamCheckAt = useRef(0)
  const lastStreamDistance = useRef<number | null>(null)
  const streamDirection = useRef(0)
  const terrain = preparedTerrain?.terrain ?? null
  const routePoints = preparedTerrain?.points ?? []
  const mobileGraphicsReady = !budgetGraphics
    || mobileGraphicsPreparedCenter === preparedTerrain?.centerDistanceMeters
  const reportStreamingTask = useCallback((centerDistanceMeters: number, task: string, error?: unknown) => {
    const metrics = scene.userData.xriftStreamingLoading as {
      centerDistanceMeters?: number; status?: string; progress?: number; phase?: string
      requiredTasks?: string[]; completedTasks?: string[]; coreReady?: boolean
      startedAt?: number; completedAt?: number; totalMs?: number; error?: string
    } | undefined
    if (!metrics || metrics.centerDistanceMeters !== centerDistanceMeters
      || metrics.status === 'ready' || metrics.status === 'error') return
    if (error !== undefined) {
      metrics.status = 'error'
      metrics.error = `${task}: ${error instanceof Error ? error.message : String(error)}`
      metrics.phase = '区間アセットの準備に失敗しました'
      return
    }
    const completed = new Set(metrics.completedTasks ?? [])
    completed.add(task)
    metrics.completedTasks = [...completed]
    const required = metrics.requiredTasks ?? []
    if (metrics.coreReady) {
      metrics.progress = Math.max(metrics.progress ?? 0, 95 + 5 * completed.size / Math.max(1, required.length))
      metrics.phase = `区間アセット ${completed.size}/${required.length}`
    }
    if (!metrics.coreReady || !required.every(name => completed.has(name))) return
    const completedAt = performance.now()
    metrics.status = 'ready'
    metrics.progress = 100
    metrics.phase = '追加区間の準備ができました'
    metrics.completedAt = completedAt
    metrics.totalMs = completedAt - (metrics.startedAt ?? completedAt)
    const history = scene.userData.xriftStreamingHistory as Array<{
      centerDistanceMeters: number; totalMs: number; phases: Array<{ name: string; durationMs: number }>
    }> | undefined
    const entry = history?.slice().reverse().find(item => item.centerDistanceMeters === centerDistanceMeters)
    if (entry) {
      entry.totalMs = metrics.totalMs
      entry.phases = [...((metrics as { phases?: Array<{ name: string; durationMs: number }> }).phases ?? [])]
    }
  }, [scene])
  const reportWorldLoadingTask = useCallback((task: string, error?: unknown) => {
    const metrics = scene.userData.xriftWorldLoading as {
      status?: string; progress?: number; phase?: string; requiredTasks?: string[]
      completedTasks?: string[]; coreReady?: boolean; startedAt?: number; completedAt?: number
      totalMs?: number; error?: string
    } | undefined
    if (!metrics || metrics.status === 'ready' || metrics.status === 'error') return
    if (error !== undefined) {
      metrics.status = 'error'
      metrics.error = `${task}: ${error instanceof Error ? error.message : String(error)}`
      metrics.phase = '全区間アセットの準備に失敗しました'
      setTerrainError(error instanceof Error ? error : new Error(String(error)))
      setInitialTaskRevision(revision => revision + 1)
      return
    }
    const completed = new Set(metrics.completedTasks ?? [])
    if (completed.has(task)) return
    completed.add(task)
    metrics.completedTasks = [...completed]
    const required = metrics.requiredTasks ?? []
    if (metrics.coreReady) {
      metrics.progress = Math.max(metrics.progress ?? 0, 95 + 5 * completed.size / Math.max(1, required.length))
      metrics.phase = `全区間アセット ${completed.size}/${required.length}`
    }
    if (metrics.coreReady && required.every(name => completed.has(name))) {
      const completedAt = performance.now()
      metrics.status = 'ready'
      metrics.progress = 100
      metrics.phase = '全区間の準備ができました'
      metrics.completedAt = completedAt
      metrics.totalMs = completedAt - (metrics.startedAt ?? completedAt)
    }
    setInitialTaskRevision(revision => revision + 1)
  }, [scene])
  activeFocus.current = preparedTerrain?.centerDistanceMeters ?? null
  useEffect(() => {
    const developmentBuild = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV === true
    if (!budgetGraphics || developmentBuild) return
    const previous = gl.debug.checkShaderErrors
    gl.debug.checkShaderErrors = false
    return () => { gl.debug.checkShaderErrors = previous }
  }, [budgetGraphics, gl])
  useEffect(() => {
    const mobileViewport = window.matchMedia('(pointer: coarse) and (max-width: 900px)')
    const applyDpr = () => {
      // XR owns its framebuffer resolution. Re-evaluate inline rendering after the session ends.
      if (gl.xr.isPresenting) return
      setDpr(budgetGraphics && mobileViewport.matches ? Math.min(initialDpr, 1.5) : initialDpr)
    }
    applyDpr()
    mobileViewport.addEventListener('change', applyDpr)
    gl.xr.addEventListener('sessionend', applyDpr)
    return () => {
      mobileViewport.removeEventListener('change', applyDpr)
      gl.xr.removeEventListener('sessionend', applyDpr)
      if (!gl.xr.isPresenting) setDpr(initialDpr)
    }
  }, [budgetGraphics, gl, initialDpr, setDpr])
  useLayoutEffect(() => {
    if (mountStage < ROUTE_MOUNT_FINAL_STAGE || !sceneryRef.current) return
    return pruneSceneryInteractionRaycasts(sceneryRef.current, [LAYERS.INTERACTABLE, LAYERS.GRABBABLE])
  }, [mountStage])
  useLayoutEffect(() => {
    if (mountStage <= 0 || pendingMountStageStart.current === null) return
    const streamingMetrics = scene.userData.xriftStreamingLoading as {
      centerDistanceMeters?: number; phases?: Array<{ name: string; durationMs: number }>
      status?: string; progress?: number; phase?: string; error?: string
    } | undefined
    const streaming = streamingMetrics?.centerDistanceMeters === preparedTerrain?.centerDistanceMeters
    const metrics = (streaming ? streamingMetrics : scene.userData.xriftWorldLoading) as {
      phases?: Array<{ name: string; durationMs: number }>; progress?: number; phase?: string; status?: string
    } | undefined
    metrics?.phases?.push({ name: `scene-stage-${mountStage}`, durationMs: performance.now() - pendingMountStageStart.current })
    if (streaming && streamingMetrics) {
      streamingMetrics.status = 'mounting'
      streamingMetrics.progress = Math.max(streamingMetrics.progress ?? 0, 83 + mountStage * 1.4)
      streamingMetrics.phase = `区間シーン ${mountStage}/${ROUTE_MOUNT_FINAL_STAGE}`
    } else if (metrics) {
      metrics.status = 'mounting'
      metrics.progress = Math.max(metrics.progress ?? 0, 70 + mountStage * 2.9)
      metrics.phase = `全区間シーン ${mountStage}/${ROUTE_MOUNT_FINAL_STAGE}`
    }
    pendingMountStageStart.current = null
  }, [mountStage, preparedTerrain, scene])
  const parking = useMemo(() => createSummitParkingSurface(ROAD_RENDER_POINTS), [])
  useEffect(() => {
    const controller = new AbortController()
    const initial = !initialLoadComplete.current
    const routeWindow = getRoutePointWindow(ROAD_RENDER_POINTS, windowRequest.centerDistanceMeters, ROUTE_WINDOW_RADIUS_METERS)
    const points = routeWindow.points
    const metrics: {
      mode: 'incremental' | 'synchronous'; sliceTargetMs: number; startedAt: number
      centerDistanceMeters: number; startDistanceMeters: number; endDistanceMeters: number
      requestedAtDistanceMeters: number; previousCenterDistanceMeters: number
      phases: Array<{ name: string; durationMs: number }>; status: string
      progress?: number; phase?: string; requiredTasks?: string[]; completedTasks?: string[]; coreReady?: boolean
      completedAt?: number; totalMs?: number; error?: string
    } = {
      mode: initialLoadingMode,
      sliceTargetMs: Math.min(8, Math.max(1, initialLoadingSliceMs)),
      startedAt: performance.now(),
      centerDistanceMeters: windowRequest.centerDistanceMeters,
      startDistanceMeters: routeWindow.startDistanceMeters,
      endDistanceMeters: routeWindow.endDistanceMeters,
      requestedAtDistanceMeters: windowRequest.requestedAtDistanceMeters,
      previousCenterDistanceMeters: windowRequest.previousCenterDistanceMeters,
      phases: [] as Array<{ name: string; durationMs: number }>,
      status: 'preparing',
      progress: 0,
      phase: initial ? '全区間を準備しています' : '地形を準備しています',
      requiredTasks: initial ? ['terrain-details', 'road-repair', 'mapped-buildings',
        ...(budgetGraphics ? ['roadside-grass', 'forest'] : ['forest'])] : [],
      completedTasks: [],
      coreReady: false,
    }
    if (initial) scene.userData.xriftWorldLoading = metrics
    else scene.userData.xriftStreamingLoading = metrics
    const measure = async <T,>(name: string, work: () => T | Promise<T>): Promise<T> => {
      const startedAt = performance.now()
      try {
        const result = await work()
        const progress: Record<string, number> = {
          terrain: 14, 'road-occlusion': 24, 'summit-collision': 34,
          'road-geometry': 49, 'road-partition': 61, 'road-collision': 70,
          'terrain-partition': 80, 'terrain-distant-partition': 83,
        }
        const stageProgress = initial ? Math.round((progress[name] ?? 0) * 0.82) : progress[name] ?? 0
        metrics.progress = Math.max(metrics.progress ?? 0, stageProgress)
        metrics.phase = ({
          terrain: '地形を準備しています', 'road-occlusion': '道路周辺を準備しています',
          'summit-collision': '衝突形状を準備しています', 'road-geometry': '道路形状を分割しています',
          'road-partition': '道路区画を準備しています', 'road-collision': '道路の衝突形状を準備しています',
          'terrain-partition': '地形区画を準備しています',
          'terrain-distant-partition': '遠景地形を準備しています',
        } as Record<string, string>)[name] ?? name
        return result
      } finally { metrics.phases.push({ name, durationMs: performance.now() - startedAt }) }
    }
    const prepare = async () => {
      const sliceMs = Math.min(8, Math.max(1, initialLoadingSliceMs))
      const terrain = await measure('terrain', () => initialLoadingMode === 'incremental'
        ? createTerrainGeometryInSlices(points, true, budgetGraphics,
          { maxSliceMs: sliceMs, signal: controller.signal })
        : createTerrainGeometry(points, true, budgetGraphics))
      const roadOcclusion = await measure('road-occlusion', () => budgetGraphics
        ? initialLoadingMode === 'incremental'
          ? createRoadOcclusionInSlices(terrain.terrain, points,
            getTerrainPlacementGrid(points), { maxSliceMs: sliceMs, signal: controller.signal })
          : createRoadOcclusion(terrain.terrain, points, getTerrainPlacementGrid(points))
        : undefined)
      const collisionTerrain = budgetGraphics ? terrain.collisionSurface ?? terrain.distant ?? terrain.terrain : terrain.terrain
      const summitCollision = await measure('summit-collision', () => initialLoadingMode === 'incremental'
        ? splitSummitTerrainCollisionInSlices(collisionTerrain, parking, 12,
          { maxSliceMs: sliceMs, signal: controller.signal })
        : splitSummitTerrainCollision(collisionTerrain, parking))
      // Collision arrays now own their compact copy; release the temporary, much larger index.
      if (budgetGraphics && terrain.collisionSurface) terrain.collisionSurface.setIndex(null)
      if (!controller.signal.aborted) {
        let streamedGeometry: PreparedTerrainScene['streamedGeometry']
        if (!initial) {
          const samples = getRoadMeshSampleIndices(points)
          const roadGeometry = await measure('road-geometry', () => createRoadGeometryInSlices(points, samples,
            { maxSliceMs: 2, signal: controller.signal }))
          const roadCells = await measure('road-partition', () => partitionIndexedGeometryInSlices(roadGeometry,
            undefined, { maxSliceMs: 2, signal: controller.signal }))
          const roadCollider = await measure('road-collision', () => createRoadParkingCollisionInSlices(roadGeometry,
            parking, summitCollision.patch, { maxSliceMs: 2, signal: controller.signal }))
          const renderTerrain = budgetGraphics ? terrain.distant ?? terrain.terrain : terrain.terrain
          const terrainCells = await measure('terrain-partition', () => partitionIndexedGeometryInSlices(renderTerrain,
            budgetGraphics ? MOBILE_TERRAIN_RENDER_CELL_SIZE_METERS : TERRAIN_RENDER_CELL_SIZE_METERS,
            { maxSliceMs: 2, signal: controller.signal }))
          const distantCells = !budgetGraphics && terrain.distant
            ? await measure('terrain-distant-partition', () => partitionIndexedGeometryInSlices(terrain.distant!,
              TERRAIN_RENDER_CELL_SIZE_METERS, { maxSliceMs: 2, signal: controller.signal })) : []
          streamedGeometry = { terrainCells, distantCells, roadGeometry, roadCells, roadCollider }
          metrics.requiredTasks = ['terrain-details', 'road-repair', 'mapped-buildings', 'forest',
            ...(budgetGraphics ? ['roadside-grass'] : [])]
          metrics.completedTasks = []
          metrics.coreReady = false
        }
        if (controller.signal.aborted) return
        metrics.status = 'geometry-prepared'
        if (!initial) {
          metrics.progress = Math.max(metrics.progress ?? 0, 85)
          metrics.phase = '次区間の基礎データができました'
        } else {
          metrics.progress = Math.max(metrics.progress ?? 0, 70)
          metrics.phase = '全区間の基礎データができました'
        }
        metrics.completedAt = performance.now()
        metrics.totalMs = metrics.completedAt - metrics.startedAt
        if (!initial) {
          const history = (scene.userData.xriftStreamingHistory ??= []) as Array<{
            centerDistanceMeters: number; startDistanceMeters: number; endDistanceMeters: number
            requestedAtDistanceMeters: number; previousCenterDistanceMeters: number
            totalMs: number; phases: Array<{ name: string; durationMs: number }>
          }>
          history.push({ centerDistanceMeters: metrics.centerDistanceMeters,
            startDistanceMeters: metrics.startDistanceMeters, endDistanceMeters: metrics.endDistanceMeters,
            requestedAtDistanceMeters: metrics.requestedAtDistanceMeters,
            previousCenterDistanceMeters: metrics.previousCenterDistanceMeters,
            totalMs: metrics.totalMs, phases: [...metrics.phases] })
          if (history.length > 128) history.shift()
        }
        initialLoadComplete.current = true
        setPreparedTerrain({ terrain, roadOcclusion, summitCollision, points,
          centerDistanceMeters: windowRequest.centerDistanceMeters, streamedGeometry })
        if (!initial) {
          pendingMountStageStart.current = performance.now()
          setMobileGraphicsPreparedCenter(null)
          setSceneVisible(false)
          setMountStage(1)
          metrics.status = 'mounting'
          metrics.phase = '道路と景観を配置しています'
        }
      }
    }
    void prepare().catch(error => {
      if (controller.signal.aborted) return
      metrics.status = 'error'
      metrics.error = error instanceof Error ? error.message : String(error)
      requestedFocus.current = activeFocus.current ?? windowRequest.centerDistanceMeters
      if (initial) setTerrainError(error instanceof Error ? error : new Error(String(error)))
      else scene.userData.xriftStreamingError = metrics.error
    })
    return () => controller.abort()
  }, [budgetGraphics, initialLoadingMode, initialLoadingSliceMs, parking, scene, windowRequest])
  // R3F の通常描画より前に配信判定を行う。正の優先度は通常描画を停止させる。
  useFrame(({ camera }) => {
    const now = performance.now()
    if (now < nextStreamCheckAt.current) return
    nextStreamCheckAt.current = now + 100
    scene.userData.xriftStreamingGate = { hasPreparedTerrain: preparedTerrain !== null,
      requestedFocusDistanceMeters: requestedFocus.current, activeFocusDistanceMeters: activeFocus.current,
      hasWorldRoot: !!worldRootRef.current, loaderReady: scene.userData.xriftWorldLoaderReady === true,
      loaderManaged: !!onPrepared }
    if (worldRootRef.current) scene.userData.xriftWorldRoot = worldRootRef.current
    if (preparedTerrain === null || requestedFocus.current !== activeFocus.current || !worldRootRef.current
      || (onPrepared && scene.userData.xriftWorldLoaderReady !== true)) return
    camera.getWorldPosition(routeCameraPosition)
    worldRootRef.current.worldToLocal(routeCameraPosition)
    const projection = getNearestRouteProjection(routeCameraPosition.x, routeCameraPosition.z, ROAD_RENDER_POINTS, routeIndex)
    const distance = projection.nearestDistanceMeters
    scene.userData.xriftStreamingGate = { ...(scene.userData.xriftStreamingGate as object),
      projectedDistanceMeters: distance, lateralMeters: projection.nearestDistance,
      currentWindowCenterDistanceMeters: preparedTerrain.centerDistanceMeters,
      nextWindowCenterDistanceMeters: getNextRouteWindowCenter(distance, streamDirection.current) }
    if (preparedTerrain.points[0]?.distanceMeters === 0
      && preparedTerrain.points[preparedTerrain.points.length - 1]?.distanceMeters === ROUTE_LENGTH_METERS) {
      scene.userData.xriftStreamingCamera = { initialized: true, fullRouteLoaded: true,
        distanceMeters: distance, lateralMeters: projection.nearestDistance,
        initialFocusDistanceMeters: preparedTerrain.centerDistanceMeters }
      return
    }
    if (!streamCameraInitialized.current) {
      const initialFocus = activeFocus.current ?? preparedTerrain.centerDistanceMeters
      if (projection.nearestDistance > ROUTE_WINDOW_RADIUS_METERS) {
        firstRejectedStreamCamera.current ??= { distanceMeters: distance, lateralMeters: projection.nearestDistance }
        scene.userData.xriftStreamingCamera = { initialized: false, initialFocusDistanceMeters: initialFocus,
          rejectedProjection: firstRejectedStreamCamera.current }
        return
      }
      streamCameraInitialized.current = true
      streamDirection.current = distance >= initialFocus ? 1 : -1
    }
    if (lastStreamDistance.current !== null && Math.abs(distance - lastStreamDistance.current) > 0.5)
      streamDirection.current = Math.sign(distance - lastStreamDistance.current)
    lastStreamDistance.current = distance
    scene.userData.xriftStreamingCamera = { initialized: true, distanceMeters: distance,
      lateralMeters: projection.nearestDistance, initialFocusDistanceMeters: activeFocus.current,
      rejectedProjection: firstRejectedStreamCamera.current }
    if (Math.abs(distance - preparedTerrain.centerDistanceMeters) < ROUTE_WINDOW_PREFETCH_METERS) return
    const nextCenter = getNextRouteWindowCenter(distance, streamDirection.current)
    if (nextCenter === preparedTerrain.centerDistanceMeters) return
    requestedFocus.current = nextCenter
    setWindowRequest(previous => ({ centerDistanceMeters: nextCenter, revision: previous.revision + 1,
      requestedAtDistanceMeters: distance, previousCenterDistanceMeters: preparedTerrain.centerDistanceMeters }))
  }, -9)
  const roadOcclusion = preparedTerrain?.roadOcclusion
  const summitCollision = preparedTerrain?.summitCollision ?? null
  useEffect(() => {
    if (!terrain || !preparedTerrain) { setMountStage(0); return }
    const center = preparedTerrain.centerDistanceMeters
    if (mountedWindowCenter.current === center) return
    mountedWindowCenter.current = center
    let stage = mountStage
    let timer = 0
    let frame = 0
    const scheduleNext = () => {
      frame = window.requestAnimationFrame(() => { timer = window.setTimeout(advance, 0) })
    }
    const advance = () => {
      if (stage >= ROUTE_MOUNT_FINAL_STAGE) return
      stage += 1
      pendingMountStageStart.current = performance.now()
      setMountStage(stage)
      if (stage < ROUTE_MOUNT_FINAL_STAGE) scheduleNext()
    }
    if (stage === 0) {
      pendingMountStageStart.current = performance.now()
      stage = 1
      setMountStage(stage)
    }
    if (stage < ROUTE_MOUNT_FINAL_STAGE) scheduleNext()
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(timer) }
  }, [preparedTerrain, terrain])
  useEffect(() => {
    const root = qualityRoot.current
    if (mountStage < ROUTE_MOUNT_FINAL_STAGE || sceneVisible || !mobileGraphicsReady || !root) return
    return compileSceneShadersWithoutBlocking(gl, scene, camera, root, () => setSceneVisible(true))
  }, [camera, gl, mobileGraphicsReady, mountStage, scene, sceneVisible])
  useEffect(() => {
    if (mountStage < ROUTE_MOUNT_FINAL_STAGE || !sceneVisible || farLandscapeStage >= 3
      || farLandscapeCompiledStage !== farLandscapeStage) return
    const timer = window.setTimeout(() => setFarLandscapeStage(stage => Math.min(3, stage + 1)),
      farLandscapeStage === 0 ? 1000 : 250)
    return () => window.clearTimeout(timer)
  }, [farLandscapeCompiledStage, farLandscapeStage, mountStage, sceneVisible])
  useEffect(() => {
    if (farLandscapeStage <= farLandscapeCompiledStage) return
    const root = farLandscapeRoots.current[farLandscapeCompiledStage]
    if (!root) return
    const nextStage = farLandscapeCompiledStage + 1
    return compileSceneShadersWithoutBlocking(gl, scene, camera, root, () => {
      setFarLandscapeCompiledStage(stage => Math.max(stage, nextStage))
    })
  }, [camera, farLandscapeCompiledStage, farLandscapeStage, gl, scene])
  const roadNormalTexture = useMemo(createRoadNormalTexture, [])
  const whitePaint = useMemo(() => createRoadPaintTexture(COLORS.roadLine), [])
  const woodlandSurface = useMemo(createThicketSurfaceTexture, [])
  const woodlandMaterial = useMemo(() => new MeshStandardMaterial({
    map: woodlandSurface,
    vertexColors: true, roughness: 1, alphaTest: 0.32,
  }), [woodlandSurface])
  useEffect(() => () => { woodlandMaterial.dispose(); woodlandSurface.dispose() }, [woodlandMaterial, woodlandSurface])
  useEffect(() => () => { roadNormalTexture.dispose() }, [roadNormalTexture])
  useEffect(() => () => { whitePaint.dispose() }, [whitePaint])
  useEffect(() => () => { parking.surface.dispose(); parking.markings.dispose() }, [parking])
  useEffect(() => {
    if (!budgetGraphics || !qualityRoot.current || !terrain || !preparedTerrain
      || mountStage < ROUTE_MOUNT_FINAL_STAGE) return
    const root = qualityRoot.current
    const centerDistanceMeters = preparedTerrain.centerDistanceMeters
    const streamingMetrics = scene.userData.xriftStreamingLoading as {
      centerDistanceMeters?: number; phases?: Array<{ name: string; durationMs: number }>
      status?: string; progress?: number; phase?: string; error?: string
    } | undefined
    const metrics = (streamingMetrics?.centerDistanceMeters === centerDistanceMeters
      ? streamingMetrics : scene.userData.xriftWorldLoading) as { phases?: Array<{ name: string; durationMs: number }> } | undefined
    const startedAt = performance.now()
    const previousBuild = mobileGraphicsBuild.current
    let active = true
    let prepared: Awaited<ReturnType<typeof prepareMobileGraphicsInSlices>> | null = null
    const build = (async () => {
      if (previousBuild) await previousBuild.catch(() => null)
      if (!active) return null
      return prepareMobileGraphicsInSlices(root, 0, { restoreFullQualityOnDispose: false, maxSliceMs: 3 })
    })()
    mobileGraphicsBuild.current = build
    void build.then(result => {
      if (!result) return
      if (!active) { result.dispose(); return }
      prepared = result
      metrics?.phases?.push({ name: 'mobile-graphics', durationMs: performance.now() - startedAt })
      if (streamingMetrics?.centerDistanceMeters === centerDistanceMeters) {
        streamingMetrics.progress = Math.max(streamingMetrics.progress ?? 0, 95)
        streamingMetrics.phase = 'モバイル描画の準備ができました'
      }
      if (streamingMetrics?.centerDistanceMeters === centerDistanceMeters && metrics?.phases) {
        const history = scene.userData.xriftStreamingHistory as Array<{
          centerDistanceMeters: number; totalMs: number; phases: Array<{ name: string; durationMs: number }>
        }> | undefined
        const entry = history?.slice().reverse().find(item => item.centerDistanceMeters === centerDistanceMeters)
        if (entry) entry.phases = [...metrics.phases]
      }
      setMobileGraphicsPreparedCenter(centerDistanceMeters)
    }).catch(error => {
      if (!active) return
      console.error('モバイル描画の分割準備に失敗しました。同期準備へ切り替えます。', error)
      if (streamingMetrics?.centerDistanceMeters === centerDistanceMeters) {
        streamingMetrics.status = 'error'
        streamingMetrics.error = `モバイル描画: ${error instanceof Error ? error.message : String(error)}`
        streamingMetrics.phase = '追加区間の描画準備に失敗しました'
        return
      }
      try {
        prepared = prepareMobileGraphics(root, 0, { restoreFullQualityOnDispose: false })
        metrics?.phases?.push({ name: 'mobile-graphics-fallback', durationMs: performance.now() - startedAt })
        setMobileGraphicsPreparedCenter(centerDistanceMeters)
      } catch (fallbackError) {
        console.error('モバイル描画の同期準備にも失敗しました', fallbackError)
      }
    }).finally(() => {
      if (mobileGraphicsBuild.current === build) mobileGraphicsBuild.current = null
    })
    return () => { active = false; prepared?.dispose() }
  }, [budgetGraphics, mountStage, preparedTerrain, scene, terrain])
  useLayoutEffect(() => {
    if (!budgetGraphics || farLandscapeStage <= 0) return
    for (let index = 0; index < farLandscapeStage; index++) {
      const root = farLandscapeRoots.current[index]
      if (!root || farLandscapeMobilePrepared.current[index]) continue
      const startedAt = performance.now()
      farLandscapeMobilePrepared.current[index] = prepareMobileGraphics(root, 0, { restoreFullQualityOnDispose: false })
      const streamingMetrics = scene.userData.xriftStreamingLoading as {
        centerDistanceMeters?: number; phases?: Array<{ name: string; durationMs: number }>
      } | undefined
      const metrics = (streamingMetrics?.centerDistanceMeters === preparedTerrain?.centerDistanceMeters
        ? streamingMetrics : scene.userData.xriftWorldLoading) as { phases?: Array<{ name: string; durationMs: number }> } | undefined
      metrics?.phases?.push({ name: `mobile-far-${index + 1}`, durationMs: performance.now() - startedAt })
    }
  }, [budgetGraphics, farLandscapeStage, preparedTerrain, scene])
  useEffect(() => () => {
    for (const prepared of farLandscapeMobilePrepared.current) prepared?.dispose()
    farLandscapeMobilePrepared.current = [null, null, null]
  }, [])
  useEffect(() => () => { scene.userData.xriftWorldReady = false }, [scene])
  useEffect(() => {
    if (!terrain || !summitCollision || mountStage < ROUTE_MOUNT_FINAL_STAGE || !sceneVisible || !mobileGraphicsReady) return
    const streamMetrics = scene.userData.xriftStreamingLoading as {
      centerDistanceMeters?: number; status?: string; progress?: number; phase?: string
      requiredTasks?: string[]; completedTasks?: string[]; coreReady?: boolean
      startedAt?: number; completedAt?: number; phases?: Array<{ name: string; durationMs: number }>
    } | undefined
    let streamActive = false
    if (streamMetrics && preparedTerrain && streamMetrics.centerDistanceMeters === preparedTerrain.centerDistanceMeters
      && streamMetrics.status !== 'error') {
      streamActive = true
      if (!streamMetrics.coreReady) {
        const completedAt = performance.now()
        streamMetrics.phases?.push({ name: 'scene-commit', durationMs: completedAt - (streamMetrics.completedAt ?? completedAt) })
      }
      streamMetrics.coreReady = true
      streamMetrics.status = 'loading-assets'
      streamMetrics.progress = Math.max(streamMetrics.progress ?? 0, 95)
      streamMetrics.phase = '沿道アセットを仕上げています'
      const previousTask = streamMetrics.completedTasks?.[0] ?? streamMetrics.requiredTasks?.[0]
      if (previousTask) reportStreamingTask(preparedTerrain.centerDistanceMeters, previousTask)
      scene.userData.xriftWorldReady = true
    }
    const worldMetrics = scene.userData.xriftWorldLoading as {
      status?: string; progress?: number; phase?: string; requiredTasks?: string[]
      completedTasks?: string[]; coreReady?: boolean; startedAt?: number; completedAt?: number; totalMs?: number
    } | undefined
    if (!streamActive && worldMetrics && worldMetrics.status !== 'error') {
      worldMetrics.coreReady = true
      const required = worldMetrics.requiredTasks ?? []
      const completed = new Set(worldMetrics.completedTasks ?? [])
      worldMetrics.progress = Math.max(worldMetrics.progress ?? 0,
        95 + 5 * completed.size / Math.max(1, required.length))
      worldMetrics.phase = `全区間アセット ${completed.size}/${required.length}`
      if (!required.every(name => completed.has(name))) {
        worldMetrics.status = 'loading-assets'
        return
      }
      worldMetrics.status = 'ready'
      worldMetrics.progress = 100
      worldMetrics.phase = '全区間の準備ができました'
      worldMetrics.completedAt = performance.now()
      worldMetrics.totalMs = worldMetrics.completedAt - (worldMetrics.startedAt ?? worldMetrics.completedAt)
    }
    if (streamActive && streamMetrics?.status !== 'ready') return
    if (!streamActive && worldMetrics?.status !== 'ready') return
    scene.userData.xriftWorldReady = true
    if (!loaderPrepared.current) {
      loaderPrepared.current = true
      onPrepared?.()
    }
  }, [initialTaskRevision, mobileGraphicsReady, mountStage, onPrepared, preparedTerrain, reportStreamingTask, scene, sceneVisible, summitCollision, terrain])
  useLayoutEffect(() => {
    if (budgetGraphics || mountStage < 7 || !preparedTerrain) return
    const streamingMetrics = scene.userData.xriftStreamingLoading as { centerDistanceMeters?: number } | undefined
    if (preparedTerrain.streamedGeometry && streamingMetrics?.centerDistanceMeters === preparedTerrain.centerDistanceMeters)
      reportStreamingTask(preparedTerrain.centerDistanceMeters, 'forest')
    else reportWorldLoadingTask('forest')
  }, [budgetGraphics, mountStage, preparedTerrain, reportStreamingTask, reportWorldLoadingTask, scene])
  const spawnFrame = useMemo(() => getRouteFrame(ROAD_RENDER_POINTS, SPAWN_DISTANCE_METERS), [])
  const spawnPosition: [number, number, number] = [
    spawnFrame.point.x,
    spawnFrame.point.y + SPAWN_CLEARANCE_METERS,
    spawnFrame.point.z,
  ]
  const spawnYaw = spawnFrame.heading * 180 / Math.PI + 180
  const inWindow = (distanceMeters: number, paddingMeters = 0) =>
    routeWindowContainsDistance(routePoints, distanceMeters, paddingMeters)
  const digitalTowerDistance = useMemo(() => getNearestRouteProjection(DIGITAL_TOWER_POSITION.x, DIGITAL_TOWER_POSITION.z,
    ROAD_RENDER_POINTS, routeIndex).nearestDistanceMeters, [routeIndex])
  const streamingMetrics = scene.userData.xriftStreamingLoading as { centerDistanceMeters?: number } | undefined
  const streamingCenter = preparedTerrain?.streamedGeometry
    && streamingMetrics?.centerDistanceMeters === preparedTerrain.centerDistanceMeters
    ? preparedTerrain.centerDistanceMeters : null
  const onStreamingTask = streamingCenter === null ? reportWorldLoadingTask
    : (task: string, error?: unknown) => reportStreamingTask(streamingCenter, task, error)

  if (terrainError) throw terrainError
  if (!terrain || !summitCollision) return null

  return (
    <>
      <group ref={qualityRoot} visible={mountStage >= 1}>
      <Skybox radius={3000} />
      <group ref={worldRootRef} position={position} scale={scale}>
        <AmbientSound root={worldRootRef} />
        <ambientLight intensity={0.35} />
        <hemisphereLight args={['#d8e5eb', '#5d5945', 0.55]} />
        <SunLight worldRootRef={worldRootRef} shadows={!budgetGraphics} />

        <group ref={sceneryRef} name="non-interactive-scenery">
          <Terrain points={routePoints} woodlandMaterial={woodlandMaterial} geometries={terrain} terrainCollision={summitCollision.outside}
            mobile={budgetGraphics} roadOcclusion={roadOcclusion} batchSize={benchmarkTerrainBatchSize}
            preparedTerrainCells={preparedTerrain?.streamedGeometry?.terrainCells}
            preparedDistantCells={preparedTerrain?.streamedGeometry?.distantCells}
            onPrepared={error => onStreamingTask('terrain-details', error)} />
          {mountStage >= 1 && <>
            {!budgetGraphics && <HorizonWoodland material={woodlandMaterial} />}
            <Road points={routePoints} parking={parking} terrainPatch={summitCollision.patch} normalTexture={roadNormalTexture}
              whitePaint={whitePaint} mobile={budgetGraphics} stage={mountStage}
              streamedGeometry={preparedTerrain?.streamedGeometry} onStreamingTask={onStreamingTask} />
            {routeWindowOverlapsRange(routePoints, ROUTE_LENGTH_METERS - 120, ROUTE_LENGTH_METERS)
              && <SummitParking parking={parking} normalTexture={roadNormalTexture} whitePaint={whitePaint} />}
          </>}
          {farLandscapeStage >= 1 && <group ref={root => { farLandscapeRoots.current[0] = root }}
            visible={farLandscapeCompiledStage >= 1}><DistantLandscape /></group>}
          {farLandscapeStage >= 2 && <group ref={root => { farLandscapeRoots.current[1] = root }}
            visible={farLandscapeCompiledStage >= 2}><FujiLandscape worldRootRef={worldRootRef} /></group>}
          {farLandscapeStage >= 3 && <group ref={root => { farLandscapeRoots.current[2] = root }}
            visible={farLandscapeCompiledStage >= 3}><IzuLandscape worldRootRef={worldRootRef} chunkSize={benchmarkIzuChunkSize} /></group>}
          {mountStage >= 4 && <>
            {routeWindowOverlapsRange(routePoints, ROADSIDE_PARKING_ENTRANCE.from - 80, ROADSIDE_PARKING_ENTRANCE.to + 80)
              && <RoadsideParking points={routePoints} normalTexture={roadNormalTexture} />}
            {routeWindowOverlapsRange(routePoints, ROADSIDE_PULLOUT.from - 80, ROADSIDE_PULLOUT.to + 80)
              && <RoadsidePullout points={routePoints} normalTexture={roadNormalTexture} />}
            {inWindow(digitalTowerDistance, 80) && <DigitalTower points={routePoints} />}
            <MappedBuildings key="mapped-buildings" points={routePoints} terrain={terrain} mobile={budgetGraphics}
              onPrepared={onStreamingTask ? error => onStreamingTask('mapped-buildings', error) : undefined} />
          </>}
          {mountStage >= 5 && <>
            <CurveWarningSigns points={routePoints} />
            {inWindow(OBSERVED_SHARP_CURVE_SIGN.distanceMeters, 12) && <ObservedSharpCurveSigns points={routePoints} />}
            {OBSERVED_ROADSIDE_CAUTION_SIGNS.filter(sign => inWindow(sign.distanceMeters, 12)).map(sign =>
              <ObservedRoadsideCautionSign key={sign.distanceMeters} points={routePoints} sign={sign} />)}
            {OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS.filter(sign => inWindow(sign.distanceMeters, 12)).map(sign =>
              <ObservedRoadsideSpeedLimitSign key={sign.distanceMeters} points={routePoints} sign={sign} />)}
            {inWindow(OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP.distanceMeters, 12)
              && <ObservedRoadsideTrafficSignGroup points={routePoints} />}
            {inWindow(OBSERVED_PERFORMING_ARTS_PARK_SIGN.distanceMeters, 12)
              && <ObservedPerformingArtsParkSign points={routePoints} />}
            {inWindow(OBSERVED_THEATRE_MUSEUM_SIGN.distanceMeters, 12)
              && <ObservedTheatreMuseumSign points={routePoints} />}
            {inWindow(OBSERVED_ROADSIDE_DOUBLE_BEND_WARNING_SIGN.distanceMeters, 12)
              && <ObservedRoadsideDoubleBendWarningSign points={routePoints} />}
            <UtilityPoles points={routePoints} />
          </>}
          {mountStage >= 6 && budgetGraphics && <MobileRoadsideGrass points={routePoints}
            onPrepared={onStreamingTask ? error => onStreamingTask('roadside-grass', error) : undefined} />}
          {mountStage >= 7 && (budgetGraphics
            ? <MobileForest key="mobile-forest" points={routePoints} roadOcclusion={roadOcclusion!} cellSize={benchmarkForestCellSize}
              onPrepared={onStreamingTask ? error => onStreamingTask('forest', error) : undefined} />
            : <Forest points={routePoints} terrainWoodlandMaterial={woodlandMaterial} shrubSurface={woodlandSurface} />)}
          {mountStage >= ROUTE_MOUNT_FINAL_STAGE && <>
            {!budgetGraphics && <RoadLeafLitter points={routePoints} />}
            {!budgetGraphics && <RoadsideThicket points={routePoints} surface={woodlandSurface} />}
            <KilometerPosts points={routePoints} />
            {routeWindowOverlapsRange(routePoints, TUNNEL.fromMeters - 60, TUNNEL.toMeters + 60)
              && <Tunnel points={routePoints} />}
            <HistoricTollMarkers points={routePoints} />
          </>}
        </group>

        {mountStage >= ROUTE_MOUNT_FINAL_STAGE && <ReadySpawnPoint position={spawnPosition} yaw={spawnYaw} />}
      </group>
      </group>
    </>
  )
}

// 高品質へ戻すときは、破棄済みのモバイル用テクスチャを再利用せず世界を作り直す。
export const World: React.FC<LoadedWorldProps> = (props) => (
  <WorldScene key={props.quality === 'full' ? 'full-quality' : 'budget-quality'} {...props} />
)
