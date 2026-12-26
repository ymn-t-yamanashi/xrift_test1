import { BufferAttribute, BufferGeometry } from 'three'
import { TERRAIN_RENDER_CELL_SIZE_METERS } from './spatialGeometry'
import { copyUint32Steps, finishIncrementalBuild } from './incrementalBuild'

export const TERRAIN_LOD_DISTANCE_METERS = 50
export const TERRAIN_DETAIL_ROAD_DISTANCE_METERS = 50
const MAX_HEIGHT_ERROR = 0.4
const MAX_COLOR_ERROR = 0.07

// 道路・側溝と区画境界を保持し、平滑な遠方の格子だけをまとめる。
export function* createDistantTerrainGeometrySteps(
  source: BufferGeometry, cellsX: number, cellsZ: number, cellStarts: Uint32Array, roadDistances: readonly number[],
): Generator<void, BufferGeometry, undefined> {
  const position = source.getAttribute('position'), color = source.getAttribute('color'), normal = source.getAttribute('normal'), index = source.getIndex()!
  const columns = Math.ceil(cellsX / 2), rows = Math.ceil(cellsZ / 2)
  const merged = new Uint8Array(columns * rows)
  const vertex = (x: number, z: number) => z * (cellsX + 1) + x
  const regular = (x: number, z: number) => {
    const start = cellStarts[z * cellsX + x], end = cellStarts[z * cellsX + x + 1]
    const a = vertex(x, z), b = a + 1, c = a + cellsX + 1, d = c + 1
    return end - start === 6 && [a, c, b, b, c, d].every((v, i) => index.getX(start + i) === v)
  }
  const matchesMidpoint = (mid: number, a: number, b: number) => {
    if (Math.abs(position.getY(mid) - (position.getY(a) + position.getY(b)) / 2) > MAX_HEIGHT_ERROR) return false
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(color.getComponent(mid, axis) - (color.getComponent(a, axis) + color.getComponent(b, axis)) / 2) > MAX_COLOR_ERROR) return false
      if (normal && Math.abs(normal.getComponent(mid, axis) - (normal.getComponent(a, axis) + normal.getComponent(b, axis)) / 2) > 0.12) return false
    }
    return true
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      if ((col + 1) % 4 === 0) yield
      const x = col * 2, z = row * 2
      if (x + 2 > cellsX || z + 2 > cellsZ) continue
      if (![0, 1].every(dz => [0, 1].every(dx => regular(x + dx, z + dz)))) continue
      const a = vertex(x, z), b = vertex(x + 2, z), c = vertex(x, z + 2), d = vertex(x + 2, z + 2)
      if (![0, 1, 2].every(dz => [0, 1, 2].every(dx =>
        roadDistances[vertex(x + dx, z + dz)] > TERRAIN_DETAIL_ROAD_DISTANCE_METERS))) continue
      // 別区画との接合部は元の格子のまま残す。
      const cell = (v: number) => Math.floor(v / TERRAIN_RENDER_CELL_SIZE_METERS)
      if (cell(position.getX(a) - 1) !== cell(position.getX(d) + 1)
        || cell(position.getZ(a) - 1) !== cell(position.getZ(d) + 1)) continue
      if (!matchesMidpoint(vertex(x + 1, z), a, b) || !matchesMidpoint(vertex(x, z + 1), a, c)
        || !matchesMidpoint(vertex(x + 2, z + 1), b, d) || !matchesMidpoint(vertex(x + 1, z + 2), c, d)
        || !matchesMidpoint(vertex(x + 1, z + 1), b, c)) continue
      merged[row * columns + col] = 1
    }
    yield
  }
  const indices: number[] = []
  const isMerged = (x: number, z: number) => x >= 0 && z >= 0 && x < columns && z < rows && !!merged[z * columns + x]
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      if ((col + 1) % 4 === 0) yield
      const x = col * 2, z = row * 2
      if (!isMerged(col, row)) {
        for (let dz = 0; dz < 2 && z + dz < cellsZ; dz++) for (let dx = 0; dx < 2 && x + dx < cellsX; dx++) {
          const n = (z + dz) * cellsX + x + dx
          for (let i = cellStarts[n]; i < cellStarts[n + 1]; i++) indices.push(index.getX(i))
        }
        continue
      }
      const a = vertex(x, z), b = vertex(x + 2, z), c = vertex(x, z + 2), d = vertex(x + 2, z + 2)
      const left = !isMerged(col - 1, row), bottom = !isMerged(col, row + 1)
      const right = !isMerged(col + 1, row), top = !isMerged(col, row - 1)
      if (!(left || bottom || right || top)) { indices.push(a, c, b, b, c, d); continue }
      // 隣の細かい格子に接する辺には中点を残して隙間を防ぐ。
      const perimeter = [a, ...(left ? [vertex(x, z + 1)] : []), c,
        ...(bottom ? [vertex(x + 1, z + 2)] : []), d, ...(right ? [vertex(x + 2, z + 1)] : []), b,
        ...(top ? [vertex(x + 1, z)] : [])]
      const center = vertex(x + 1, z + 1)
      for (let i = 0; i < perimeter.length; i++) indices.push(center, perimeter[i], perimeter[(i + 1) % perimeter.length])
    }
    yield
  }
  // 格子外の路肩と接続面はそのまま残す。
  for (let i = cellStarts[cellsX * cellsZ]; i < index.count; i++) indices.push(index.getX(i))
  const geometry = new BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
  geometry.setIndex(new BufferAttribute(yield* copyUint32Steps(indices), 1))
  return geometry
}

export const createDistantTerrainGeometry = (
  source: BufferGeometry, cellsX: number, cellsZ: number, cellStarts: Uint32Array, roadDistances: readonly number[],
) => {
  return finishIncrementalBuild(createDistantTerrainGeometrySteps(source, cellsX, cellsZ, cellStarts, roadDistances))
}
