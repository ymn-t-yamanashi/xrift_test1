import { Box3, BufferGeometry, Sphere, Uint32BufferAttribute, Vector3 } from 'three'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

export const RENDER_CELL_SIZE_METERS = 320
export const TERRAIN_RENDER_CELL_SIZE_METERS = 400
export const MOBILE_TERRAIN_RENDER_CELL_SIZE_METERS = 160

// 頂点と法線を共有し、三角形のインデックスと境界だけを区画ごとに分ける。
export function* partitionIndexedGeometrySteps(source: BufferGeometry, cellSize = RENDER_CELL_SIZE_METERS) {
  if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('区画幅は正の有限値が必要です')
  const positions = source.getAttribute('position')
  const index = source.getIndex()
  if (!positions || !index || index.count % 3 !== 0) {
    throw new Error('区画化にはインデックス付き三角形メッシュが必要です')
  }
  const groups = source.groups.length ? source.groups : [{ start: 0, count: index.count, materialIndex: 0 }]
  const cells = new Map<string, { indices: Map<number, number[]>; bounds: Box3 }>()
  const vertex = new Vector3()
  let triangles = 0
  for (const group of groups) {
    if (group.start % 3 || group.count % 3 || group.start + group.count > index.count) {
      throw new Error('三角形の材質範囲が不正です')
    }
    const materialIndex = group.materialIndex ?? 0
    for (let triangle = group.start; triangle < group.start + group.count; triangle += 3) {
      const a = index.getX(triangle), b = index.getX(triangle + 1), c = index.getX(triangle + 2)
      const x = (positions.getX(a) + positions.getX(b) + positions.getX(c)) / 3
      const z = (positions.getZ(a) + positions.getZ(b) + positions.getZ(c)) / 3
      const key = `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}`
      let cell = cells.get(key)
      if (!cell) {
        cell = { indices: new Map(), bounds: new Box3() }
        cells.set(key, cell)
      }
      let indices = cell.indices.get(materialIndex)
      if (!indices) {
        indices = []
        cell.indices.set(materialIndex, indices)
      }
      indices.push(a, b, c)
      for (const i of [a, b, c]) cell.bounds.expandByPoint(vertex.fromBufferAttribute(positions, i))
      triangles += 1
      if (triangles % 512 === 0) yield
    }
  }
  const result = []
  let copiedIndices = 0
  for (const [key, cell] of cells) {
    const geometry = new BufferGeometry()
    for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
    const indices: number[] = []
    for (const [materialIndex, entries] of cell.indices) {
      if (source.groups.length) geometry.addGroup(indices.length, entries.length, materialIndex)
      for (const entry of entries) {
        indices.push(entry)
        copiedIndices += 1
        if (copiedIndices % 4096 === 0) yield
      }
    }
    geometry.setIndex(new Uint32BufferAttribute(indices, 1))
    geometry.boundingBox = cell.bounds
    geometry.boundingSphere = cell.bounds.getBoundingSphere(new Sphere())
    result.push({ key, geometry })
    yield
  }
  return result
}

export const partitionIndexedGeometry = (source: BufferGeometry, cellSize = RENDER_CELL_SIZE_METERS) =>
  finishIncrementalBuild(partitionIndexedGeometrySteps(source, cellSize))

export const partitionIndexedGeometryInSlices = (source: BufferGeometry, cellSize = RENDER_CELL_SIZE_METERS,
  options: { maxSliceMs?: number; signal?: AbortSignal } = {}) =>
  runIncrementalBuild(partitionIndexedGeometrySteps(source, cellSize), options)
