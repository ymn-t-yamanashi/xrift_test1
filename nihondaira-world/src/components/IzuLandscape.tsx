import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { Frustum, Matrix4, Vector3, type Group, type Mesh, type PerspectiveCamera } from 'three'
import { createIzuChunks, createIzuGeometry, createIzuMaterial, createIzuSeaHorizon, getIzuMaxDistance, isIzuChunkVisible } from '../izuLandscape'
import { addSceneBeforeRender, isSceneBeforeRenderActive } from '../sceneBeforeRender'

export const IzuLandscape = ({ worldRootRef, chunkSize = 40 }: { worldRootRef: RefObject<Group | null>; chunkSize?: 20 | 40 | 80 }) => {
  const scene = useThree(state => state.scene)
  const chunksRef = useRef<Group>(null), fullRef = useRef<Mesh>(null)
  const cameraPosition = useMemo(() => new Vector3(), [])
  const maxDistance = useMemo(() => ({ value: 3920 }), [])
  const geometry = useMemo(createIzuGeometry, [])
  const chunks = useMemo(() => createIzuChunks(geometry, chunkSize), [geometry, chunkSize])
  const material = useMemo(() => createIzuMaterial(cameraPosition, maxDistance), [cameraPosition, maxDistance])
  const sea = useMemo(() => createIzuSeaHorizon(cameraPosition, maxDistance), [cameraPosition, maxDistance])
  const scratch = useMemo(() => ({ projection: new Matrix4(), inverse: new Matrix4(), frustum: new Frustum() }), [])
  const restore = useMemo(() => () => {
    if (chunksRef.current) chunksRef.current.visible = false
    if (fullRef.current) fullRef.current.visible = true
  }, [])
  useFrame(({ camera }) => {
    if (worldRootRef.current) {
      camera.getWorldPosition(cameraPosition)
      worldRootRef.current.worldToLocal(cameraPosition)
    }
    // 外部で描画フックが置き換わった場合は全体メッシュへ戻す。
    if (!isSceneBeforeRenderActive(scene)) {
      restore()
      if (worldRootRef.current) {
        worldRootRef.current.updateWorldMatrix(true, false)
        maxDistance.value = getIzuMaxDistance((camera as PerspectiveCamera).far, worldRootRef.current.matrixWorld.getMaxScaleOnAxis())
      }
    }
  })
  useLayoutEffect(() => {
    const remove = addSceneBeforeRender(scene, (renderer, _scene, camera) => {
      const group = chunksRef.current, full = fullRef.current, root = worldRootRef.current
      if (root) {
        scratch.inverse.copy(root.matrixWorld).invert()
        // XRでは両眼の姿勢が更新された後の描画カメラを使う。
        cameraPosition.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(scratch.inverse)
        maxDistance.value = getIzuMaxDistance((camera as PerspectiveCamera).far, root.matrixWorld.getMaxScaleOnAxis())
      }
      if (!group || !full || !root || renderer.xr.isPresenting || !(camera as PerspectiveCamera).isPerspectiveCamera) {
        restore()
        return
      }
      scratch.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.matrixWorld)
      scratch.frustum.setFromProjectionMatrix(scratch.projection)
      group.visible = true
      full.visible = false
      for (let i = 0; i < chunks.length; i++)
        group.children[i].visible = isIzuChunkVisible(chunks[i].bounds, cameraPosition, scratch.frustum)
    })
    return () => { remove(); restore() }
  }, [scene, worldRootRef, cameraPosition, maxDistance, chunks, scratch, restore])
  useEffect(() => () => {
    geometry.dispose()
    for (const chunk of chunks) chunk.geometry.dispose()
    material.dispose(); sea.geometry.dispose(); sea.material.dispose()
  }, [geometry, chunks, material, sea])
  // 頂点はシェーダーで投影するため、元の境界球では除外できない。
  return <>
    <mesh ref={fullRef} name="izu-landscape" geometry={geometry} material={material} frustumCulled={false} dispose={null} />
    <group ref={chunksRef} visible={false} dispose={null}>
      {chunks.map(chunk => <mesh key={chunk.key} name="izu-landscape-chunk" geometry={chunk.geometry}
        material={material} frustumCulled={false} dispose={null} />)}
    </group>
    <mesh name="izu-sea-horizon" geometry={sea.geometry} material={sea.material} renderOrder={-1000} frustumCulled={false} dispose={null} />
  </>
}
