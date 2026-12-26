import { BufferAttribute, BufferGeometry } from 'three'
import { TERRAIN_RENDER_CELL_SIZE_METERS } from './spatialGeometry'
import { TERRAIN_DETAIL_ROAD_DISTANCE_METERS } from './terrainSimplification'
import { copyUint32Steps, finishIncrementalBuild } from './incrementalBuild'

// 道路と起伏を保持し、平滑な地表だけを2×2または4×4格子にまとめる。
export type BudgetTerrainMode = 'terrain' | 'canopy' | 'collision'
export function* createBudgetTerrainGeometrySteps(
  source: BufferGeometry, cellsX: number, cellsZ: number, cellStarts: Uint32Array, roadDistances: readonly number[], mode: BudgetTerrainMode = 'terrain',
): Generator<void, BufferGeometry, undefined> {
  const p = source.getAttribute('position'), color = source.getAttribute('color'), normal = source.getAttribute('normal')
  const index = source.getIndex()!, stride = cellsX + 1
  const vertex = (x: number, z: number) => z * stride + x
  const spans = new Uint8Array(cellsX * cellsZ).fill(1)
  const regular = (x: number, z: number) => {
    const cell = z * cellsX + x, start = cellStarts[cell], a = vertex(x, z), c = a + stride
    return cellStarts[cell + 1] - start === 6 && [a, c, a + 1, a + 1, c, c + 1].every((v, i) => index.getX(start + i) === v)
  }
  const canMerge = (x: number, z: number, n: number) => {
    if (x + n > cellsX || z + n > cellsZ) return false
    const a = vertex(x, z), b = vertex(x + n, z), c = vertex(x, z + n), d = vertex(x + n, z + n)
    // 描画区画の境界をまたぐ統合を避ける。
    const cell = (v: number) => Math.floor(v / TERRAIN_RENDER_CELL_SIZE_METERS)
    if (cell(p.getX(a) - 1) !== cell(p.getX(d) + 1) || cell(p.getZ(a) - 1) !== cell(p.getZ(d) + 1)) return false
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++)
      if (spans[(z + j) * cellsX + x + i] !== 1 || !regular(x + i, z + j)) return false
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const v = vertex(x + i, z + j)
      const protectedRoadDistance = mode === 'canopy' ? 25
        : mode === 'collision' ? 80 : TERRAIN_DETAIL_ROAD_DISTANCE_METERS
      if (roadDistances[v] <= protectedRoadDistance) return false
      const u = i / n, w = j / n
      const interpolate = (attribute: typeof p, axis: number) => u + w <= 1
        ? attribute.getComponent(a, axis) * (1 - u - w) + attribute.getComponent(b, axis) * u + attribute.getComponent(c, axis) * w
        : attribute.getComponent(d, axis) * (u + w - 1) + attribute.getComponent(b, axis) * (1 - w) + attribute.getComponent(c, axis) * (1 - u)
      // 表示地形・林冠・衝突面ごとの高さ誤差上限を適用する。
      const maxHeightError = mode === 'collision' ? 2 : mode === 'canopy' ? 2.5 : 0.2
      if (Math.abs(p.getY(v) - interpolate(p, 1)) > maxHeightError) return false
      // 林冠と衝突面は地表の色・法線を使わない。
      if (mode !== 'terrain') continue
      for (let k = 0; k < 3; k++) {
        if (color && Math.abs(color.getComponent(v, k) - interpolate(color, k)) > 0.035) return false
        if (normal && Math.abs(normal.getComponent(v, k) - interpolate(normal, k)) > 0.06) return false
      }
    }
    return true
  }
  const mergeSpans = mode === 'collision' ? [16, 8, 4, 2] : mode === 'terrain' ? [8, 4, 2] : [4, 2]
  for (const n of mergeSpans) {
    for (let z = 0; z + n <= cellsZ; z += n) {
      for (let x = 0; x + n <= cellsX; x += n) {
        if ((x / n + 1) % 2 === 0) yield
        if (!canMerge(x, z, n)) continue
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) spans[(z + j) * cellsX + x + i] = n
      }
      yield
    }
  }
  const indices: number[] = []
  const spanAt = (x: number, z: number) => x < 0 || z < 0 || x >= cellsX || z >= cellsZ ? 1 : spans[z * cellsX + x]
  for (let z = 0; z < cellsZ; z++) {
    for (let x = 0; x < cellsX; x++) {
      const n = spanAt(x, z)
      if ((x + 1) % 4 === 0) yield
      if (n === 1) {
        const cell = z * cellsX + x
        for (let i = cellStarts[cell]; i < cellStarts[cell + 1]; i++) indices.push(index.getX(i))
        continue
      }
      if (x % n || z % n) continue
      const perimeter: number[] = []
      for (let j = 0; j < n; j++) {
        const neighbor = spanAt(x - 1, z + j)
        if (j === 0 || (z + j) % neighbor === 0) perimeter.push(vertex(x, z + j))
      }
      for (let j = 0; j < n; j++) {
        const neighbor = spanAt(x + j, z + n)
        if (j === 0 || (x + j) % neighbor === 0) perimeter.push(vertex(x + j, z + n))
      }
      for (let j = 0; j < n; j++) {
        const neighbor = spanAt(x + n, z + n - 1 - j)
        if (j === 0 || (z + n - j) % neighbor === 0) perimeter.push(vertex(x + n, z + n - j))
      }
      for (let j = 0; j < n; j++) {
        const neighbor = spanAt(x + n - 1 - j, z - 1)
        if (j === 0 || (x + n - j) % neighbor === 0) perimeter.push(vertex(x + n - j, z))
      }
      if (perimeter.length === 4) indices.push(vertex(x, z), vertex(x, z + n), vertex(x + n, z),
        vertex(x + n, z), vertex(x, z + n), vertex(x + n, z + n))
      else {
        const center = vertex(x + n / 2, z + n / 2)
        for (let i = 0; i < perimeter.length; i++) indices.push(center, perimeter[i], perimeter[(i + 1) % perimeter.length])
      }
    }
    yield
  }
  for (let i = cellStarts[cellsX * cellsZ]; i < index.count; i++) indices.push(index.getX(i))
  const result = new BufferGeometry()
  if (mode === 'collision') result.setAttribute('position', p)
  else for (const [name, attribute] of Object.entries(source.attributes)) result.setAttribute(name, attribute)
  result.setIndex(new BufferAttribute(yield* copyUint32Steps(indices), 1))
  return result
}

export const createBudgetTerrainGeometry = (
  source: BufferGeometry, cellsX: number, cellsZ: number, cellStarts: Uint32Array, roadDistances: readonly number[], mode: BudgetTerrainMode = 'terrain',
) => {
  return finishIncrementalBuild(createBudgetTerrainGeometrySteps(source, cellsX, cellsZ, cellStarts, roadDistances, mode))
}
