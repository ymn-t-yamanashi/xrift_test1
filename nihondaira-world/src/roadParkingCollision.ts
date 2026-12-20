import type { BufferGeometry } from 'three'
import type { createSummitParkingSurface } from './summitParkingSurface'

// 道路と駐車場を同じ衝突形状にして、入口で接地判定が途切れるのを防ぐ。
export const createRoadParkingCollision = (road: BufferGeometry, parking: ReturnType<typeof createSummitParkingSurface>) => {
  const roadPositions = road.getAttribute('position'), roadIndices = road.getIndex()!
  const parkingPositions = parking.surface.getAttribute('position'), parkingIndices = parking.surface.getIndex()!
  const positions = new Float32Array((roadPositions.count + parkingPositions.count) * 3)
  const indices = new Uint32Array(roadIndices.count + parkingIndices.count)
  for (let i = 0; i < roadPositions.count; i++) {
    positions[i * 3] = roadPositions.getX(i)
    positions[i * 3 + 1] = roadPositions.getY(i)
    positions[i * 3 + 2] = roadPositions.getZ(i)
  }
  const { centerX, centerY, centerZ, heading } = parking.layout
  const cos = Math.cos(heading), sin = Math.sin(heading)
  for (let i = 0; i < parkingPositions.count; i++) {
    const x = parkingPositions.getX(i), z = parkingPositions.getZ(i), offset = (roadPositions.count + i) * 3
    positions[offset] = centerX + x * cos + z * sin
    positions[offset + 1] = centerY + parkingPositions.getY(i)
    positions[offset + 2] = centerZ - x * sin + z * cos
  }
  for (let i = 0; i < roadIndices.count; i++) indices[i] = roadIndices.getX(i)
  for (let i = 0; i < parkingIndices.count; i++) indices[roadIndices.count + i] = roadPositions.count + parkingIndices.getX(i)
  return [positions, indices] as [Float32Array, Uint32Array]
}
