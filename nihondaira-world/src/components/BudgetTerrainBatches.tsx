import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3, type BufferGeometry, type Group, type Mesh } from 'three'
import { createStaticGeometryBatches, mergeStaticGeometryEntries, type StaticGeometryEntry } from '../staticGeometryBatches'
import { isOccludedFromAllViews, ROAD_OCCLUSION_MAX_DISTANCE_METERS, type RoadOcclusion } from '../mobileGraphics'
import { cacheStaticMeshGroup } from '../staticMeshGroup'
import { addSceneBeforeRender, isSceneBeforeRenderActive } from '../sceneBeforeRender'
import { createMultiViewFrustum } from '../geometryVisibility'

type Batch = ReturnType<typeof createStaticGeometryBatches>[number]

const StaticBatch = ({ batch, register }: { batch: Batch; register: (key: string, group: Group | null) => void }) => {
  const ref = useRef<Group>(null)
  useLayoutEffect(() => ref.current ? cacheStaticMeshGroup(ref.current) : undefined, [batch])
  return <group ref={group => { ref.current = group; register(batch.key, group) }} dispose={null}>
    {batch.entries.map(({ key, name, geometry, material }) =>
      <mesh key={key} name={name} geometry={geometry} material={material} frustumCulled={false} dispose={null} />)}
  </group>
}

// 大区画が視野外なら、その中の地形・林冠メッシュを描画対象から外す。
export const BudgetTerrainBatches = ({ entries, roadOcclusion, batchSize = 384, sourceGeometries = [] }: {
  entries: readonly StaticGeometryEntry[]; roadOcclusion?: RoadOcclusion; batchSize?: 384 | 480
  sourceGeometries?: readonly BufferGeometry[]
}) => {
  const root = useRef<Group>(null), groups = useRef(new Map<string, Group>())
  const scene = useThree(state => state.scene)
  const cameraPosition = useMemo(() => new Vector3(), [])
  const eyePositions = useMemo(() => [new Vector3(), new Vector3()], [])
  const occlusionByMesh = useMemo(() => new WeakMap<Mesh, { x: number; y: number; z: number; blocked: boolean }>(), [roadOcclusion])
  const batches = useMemo(() => createStaticGeometryBatches(entries, batchSize).map(batch => ({
    ...batch, entries: mergeStaticGeometryEntries(batch.entries,
      entry => entry.name === 'terrain' || entry.name.startsWith('forest-canopy-')),
  })), [entries, batchSize])
  const gpuResident = useMemo(() => new WeakSet<Mesh['geometry']>(), [batches])
  useEffect(() => () => {
    const original = new Set(entries.map(entry => entry.geometry))
    for (const batch of batches) for (const entry of batch.entries)
      if (!original.has(entry.geometry)) entry.geometry.dispose()
  }, [batches, entries])
  const viewFrustum = useMemo(createMultiViewFrustum, [])
  const register = useMemo(() => (key: string, group: Group | null) => {
    if (group) groups.current.set(key, group)
    else groups.current.delete(key)
  }, [])
  const restoreVisibility = useMemo(() => () => {
    for (const group of groups.current.values()) {
      group.visible = true
      for (const child of group.children) { child.visible = true; child.frustumCulled = true }
    }
  }, [])
  useFrame(() => {
    // 外部の描画フックが置き換わった場合、古い非表示状態を残さない。
    if (!isSceneBeforeRenderActive(scene)) restoreVisibility()
  }, -100)
  useLayoutEffect(() => {
    const remove = addSceneBeforeRender(scene, (...args) => {
      const [renderer, , camera] = args
      if (!root.current) return
      const xrEyes = renderer.xr.isPresenting ? renderer.xr.getCamera().cameras : []
      const eyeCount = Math.min(xrEyes.length, eyePositions.length)
      const viewCamera = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera
      viewFrustum.update(viewCamera, root.current.matrixWorld)
      if (renderer.xr.isPresenting && eyeCount > 0) {
        cameraPosition.set(0, 0, 0)
        for (let index = 0; index < eyeCount; index++) {
          eyePositions[index].setFromMatrixPosition(xrEyes[index].matrixWorld)
          root.current.worldToLocal(eyePositions[index])
          cameraPosition.add(eyePositions[index])
        }
        cameraPosition.multiplyScalar(1 / eyeCount)
      } else if (!renderer.xr.isPresenting) {
        camera.getWorldPosition(cameraPosition)
        root.current.worldToLocal(cameraPosition)
      }
      for (const batch of batches) {
        const group = groups.current.get(batch.key)
        if (!group) continue
        group.visible = viewFrustum.intersects(batch.bounds)
        if (!group.visible) {
          for (const child of group.children) {
            child.visible = false
            const geometry = (child as Mesh).geometry
            if (gpuResident.has(geometry)) { geometry.dispose(); gpuResident.delete(geometry) }
          }
          continue
        }
        for (const child of group.children) {
          const mesh = child as Mesh
          const bounds = mesh.geometry.boundingBox
          // 通常視点は区画の境界箱で判定済み。XRでは両目のどちらかに入るセルだけを残す。
          child.frustumCulled = renderer.xr.isPresenting
          const inFrustum = !bounds || viewFrustum.intersects(bounds)
          if (!inFrustum) {
            child.visible = false
            if (gpuResident.has(mesh.geometry)) {
              mesh.geometry.dispose(); gpuResident.delete(mesh.geometry)
            }
            continue
          }
          const distance = bounds?.distanceToPoint(cameraPosition) ?? Infinity
          const cached = occlusionByMesh.get(mesh)
          const moved = !cached || (cameraPosition.x - cached.x) ** 2
            + (cameraPosition.y - cached.y) ** 2 + (cameraPosition.z - cached.z) ** 2 >= 0.25
          let blocked = cached?.blocked ?? false
          if (!roadOcclusion || distance < 65 || distance > ROAD_OCCLUSION_MAX_DISTANCE_METERS - 5
            || (renderer.xr.isPresenting && eyeCount === 0)) {
            blocked = false
            occlusionByMesh.set(mesh, { x: cameraPosition.x, y: cameraPosition.y, z: cameraPosition.z, blocked })
          } else if (moved) {
            blocked = renderer.xr.isPresenting
              ? isOccludedFromAllViews(eyePositions, bounds!, roadOcclusion, eyeCount)
              : roadOcclusion(cameraPosition, bounds!)
            occlusionByMesh.set(mesh, { x: cameraPosition.x, y: cameraPosition.y, z: cameraPosition.z, blocked })
          }
          child.visible = !blocked
          if (blocked) {
            if (gpuResident.has(mesh.geometry)) { mesh.geometry.dispose(); gpuResident.delete(mesh.geometry) }
          } else gpuResident.add(mesh.geometry)
        }
      }
    })
    return () => {
      remove()
      restoreVisibility()
    }
  }, [scene, batches, viewFrustum, restoreVisibility, roadOcclusion, cameraPosition, eyePositions, occlusionByMesh, gpuResident])
  return <group ref={root} userData={{ mobileSourceGeometries: sourceGeometries }}>
    {batches.map(batch => <StaticBatch key={batch.key} batch={batch} register={register} />)}
  </group>
}
