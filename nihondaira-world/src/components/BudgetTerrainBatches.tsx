import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Frustum, Matrix4, type Group, type Mesh } from 'three'
import { createStaticGeometryBatches, mergeStaticGeometryEntries, type StaticGeometryEntry } from '../staticGeometryBatches'
import { cacheStaticMeshGroup } from '../staticMeshGroup'
import { addSceneBeforeRender, isSceneBeforeRenderActive } from '../sceneBeforeRender'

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
export const BudgetTerrainBatches = ({ entries }: { entries: readonly StaticGeometryEntry[] }) => {
  const root = useRef<Group>(null), groups = useRef(new Map<string, Group>())
  const scene = useThree(state => state.scene)
  const batches = useMemo(() => createStaticGeometryBatches(entries).map(batch => ({
    ...batch, entries: mergeStaticGeometryEntries(batch.entries),
  })), [entries])
  useEffect(() => () => {
    const original = new Set(entries.map(entry => entry.geometry))
    for (const batch of batches) for (const entry of batch.entries)
      if (!original.has(entry.geometry)) entry.geometry.dispose()
  }, [batches, entries])
  const scratch = useMemo(() => ({ projection: new Matrix4(), frustum: new Frustum() }), [])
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
      if (!renderer.xr.isPresenting) {
        scratch.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.current.matrixWorld)
        scratch.frustum.setFromProjectionMatrix(scratch.projection)
      }
      for (const batch of batches) {
        const group = groups.current.get(batch.key)
        if (!group) continue
        group.visible = renderer.xr.isPresenting || scratch.frustum.intersectsBox(batch.bounds)
        if (!group.visible) continue
        for (const child of group.children) {
          const bounds = (child as Mesh).geometry.boundingBox
          // 通常視点は区画の境界箱で判定済み。XRでは両眼の視錐台判定を Three.js に戻す。
          child.frustumCulled = renderer.xr.isPresenting
          child.visible = renderer.xr.isPresenting || !bounds || scratch.frustum.intersectsBox(bounds)
        }
      }
    })
    return () => {
      remove()
      restoreVisibility()
    }
  }, [scene, batches, scratch, restoreVisibility])
  return <group ref={root}>{batches.map(batch => <StaticBatch key={batch.key} batch={batch} register={register} />)}</group>
}
