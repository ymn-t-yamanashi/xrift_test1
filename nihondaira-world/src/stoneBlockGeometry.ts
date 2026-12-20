import { BufferGeometry, Float32BufferAttribute } from 'three'

// 道路側の面取りを共有する石積み用ブロック。寸法は壁のインスタンス基準。
export const createStoneBlockGeometry = () => {
  const halfX = 0.22, halfY = 0.2, halfZ = 1
  const ring = (inset: number, x: number): Array<[number, number, number]> => {
    const y = halfY - inset, z = halfZ - inset
    const cutY = 0.035, cutZ = 0.06
    return [
      [x, -y + cutY, -z], [x, y - cutY * 0.7, -z],
      [x, y, -z + cutZ], [x, y, z - cutZ * 1.4],
      [x, y - cutY, z], [x, -y + cutY * 0.7, z],
      [x, -y, z - cutZ], [x, -y, -z + cutZ * 1.2],
    ]
  }
  const front = ring(0.025, halfX)
  const rim = ring(0, halfX - 0.04)
  const back = ring(0, -halfX)
  const positions: number[] = [], uvs: number[] = []
  const vertex = (p: [number, number, number]) => {
    positions.push(...p)
    uvs.push((p[2] + halfZ) / (2 * halfZ), (p[1] + halfY) / (2 * halfY))
  }
  const triangle = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    vertex(a); vertex(b); vertex(c)
  }
  for (let i = 0; i < front.length; i += 1) {
    const next = (i + 1) % front.length
    triangle([halfX, 0, 0], front[i], front[next])
    triangle(rim[i], rim[next], front[i])
    triangle(front[i], rim[next], front[next])
    triangle(rim[next], rim[i], back[i])
    triangle(back[i], back[next], rim[next])
    triangle([-halfX, 0, 0], back[next], back[i])
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  return geometry
}
