import type { Color, Matrix4 } from 'three'

export const INSTANCE_CELL_SIZE_METERS = 320

export interface SpatialInstance {
  matrix: Matrix4
  color?: Color
}

// 共有形状を保ったまま、描画範囲外の植生をセル単位で除外できるようにする。
export const groupSpatialInstances = (instances: readonly SpatialInstance[], cellSize = INSTANCE_CELL_SIZE_METERS) => {
  if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('セル幅は正の有限値が必要です')
  const cells = new Map<string, SpatialInstance[]>()
  for (const instance of instances) {
    const elements = instance.matrix.elements
    const key = `${Math.floor(elements[12] / cellSize)}:${Math.floor(elements[14] / cellSize)}`
    const cell = cells.get(key)
    if (cell) cell.push(instance)
    else cells.set(key, [instance])
  }
  return [...cells].map(([key, entries]) => ({ key, entries }))
}
