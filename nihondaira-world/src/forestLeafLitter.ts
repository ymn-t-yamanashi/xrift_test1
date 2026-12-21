import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three'
import { createFallenLeafGeometry } from './roadLeafLitter'

export const FOREST_LEAF_PATCH_RADIUS = 0.43
const PALETTE = ['#92703e', '#79603b', '#a4824c', '#725739', '#817044', '#777044']
const random = (seed: number) => {
  const n = Math.sin(seed * 12.9898 + 4.23) * 43758.5453
  return n - Math.floor(n)
}

// 一枚ごとに向きと色を変えた、共有できる落ち葉の小さな集まり。
export const createForestLeafPatchGeometry = (simple = false) => {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const leaf = simple ? null : createFallenLeafGeometry()
  const leafPosition = leaf?.getAttribute('position'), leafColor = leaf?.getAttribute('color')
  const leafIndex = leaf?.getIndex()
  for (let i = 0; i < 12; i++) {
    const angle = i * 2.39996 + random(i + 31) * 0.4
    const radius = 0.34 * Math.sqrt((i + 0.5) / 12)
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius
    const yaw = random(i + 47) * Math.PI * 2, scale = 0.75 + random(i + 61) * 0.5
    const color = new Color(PALETTE[Math.floor(random(i + 73) * PALETTE.length)])
    const c = Math.cos(yaw), s = Math.sin(yaw), first = positions.length / 3
    const put = (lx: number, ly: number, lz: number, shade = 1) => {
      positions.push(x + (lx * c + lz * s) * scale, ly * scale + 0.004, z + (-lx * s + lz * c) * scale)
      colors.push(color.r * shade, color.g * shade, color.b * shade)
    }
    if (leaf && leafPosition && leafColor && leafIndex) {
      for (let v = 0; v < leafPosition.count; v++) {
        put(leafPosition.getX(v), leafPosition.getY(v), leafPosition.getZ(v), leafColor.getY(v))
      }
      for (let v = 0; v < leafIndex.count; v++) indices.push(first + leafIndex.getX(v))
      // 葉面に沿う主脈と側脈。葉の折れ目よりわずかに上に置く。
      const vein = (a: number[], b: number[], c: number[], d: number[]) => {
        const start = positions.length / 3
        for (const [lx, ly, lz] of [a, b, c, d]) put(lx, ly, lz, 1.19)
        indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3)
      }
      const spine = [[-0.043, 0.005], [0, 0.0105], [0.041, 0.005]]
      for (let k = 1; k < spine.length; k++) {
        const [az, ay] = spine[k - 1], [bz, by] = spine[k]
        vein([-0.0008, ay, az], [0.0008, ay, az], [-0.0006, by, bz], [0.0006, by, bz])
      }
      for (const z of [-0.022, 0.006]) for (const side of [-1, 1]) {
        const y = z < 0 ? 0.008 : 0.010
        vein([0, y, z], [0, y, z + 0.001], [side * 0.012, 0.004, z + 0.012],
          [side * 0.012, 0.004, z + 0.013])
      }
    } else {
      put(0, 0.002, -0.052, 0.75); put(-0.018, 0.004, 0, 0.85)
      put(0, 0.008, 0.052, 0.95); put(0.018, 0.004, 0, 0.85)
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3)
    }
  }
  leaf?.dispose()
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// 地表の描画高さを周囲で照合し、急な折れや舗装にかかる候補を除く。
export const createForestLeafPatches = (
  trees: readonly { x: number; z: number }[],
  ground: (x: number, z: number, radius: number) => number | null,
) => {
  const patches: Array<{ x: number; y: number; z: number; normal: [number, number, number]; yaw: number; scale: number; shade: number }> = []
  for (const tree of trees) {
    const seed = tree.x * 0.53 + tree.z * 0.37
    const count = 2 + Math.floor(random(seed + 11) * 3)
    for (let i = 0; i < count; i++) {
      const angle = random(seed + i * 19 + 17) * Math.PI * 2
      const distance = 0.9 + random(seed + i * 19 + 23) * 2.5
      const x = tree.x + Math.cos(angle) * distance, z = tree.z + Math.sin(angle) * distance
      const scale = 0.8 + random(seed + i * 19 + 29) * 0.35
      const radius = FOREST_LEAF_PATCH_RADIUS * scale
      const y = ground(x, z, radius)
      if (y === null) continue
      const samples = [[radius, 0], [-radius, 0], [0, radius], [0, -radius]]
        .map(([dx, dz]) => ground(x + dx, z + dz, radius))
      if (samples.some(h => h === null)) continue
      const [east, west, south, north] = samples as number[]
      const dx = (east - west) / (radius * 2), dz = (south - north) / (radius * 2)
      if (Math.max(Math.abs((east + west) / 2 - y), Math.abs((south + north) / 2 - y)) > 0.025) continue
      const normal = new Vector3(-dx, 1, -dz).normalize()
      patches.push({ x, y: y + 0.012, z, normal: [normal.x, normal.y, normal.z],
        yaw: random(seed + i * 19 + 37) * Math.PI * 2, scale,
        shade: 0.78 + random(seed + i * 19 + 41) * 0.22 })
    }
  }
  return patches
}

export const getForestLeafPatchMatrix = (patch: ReturnType<typeof createForestLeafPatches>[number]) => {
  const up = new Vector3(0, 1, 0)
  const rotation = new Quaternion().setFromUnitVectors(up, new Vector3(...patch.normal))
    .multiply(new Quaternion().setFromAxisAngle(up, patch.yaw))
  return new Matrix4().compose(new Vector3(patch.x, patch.y, patch.z), rotation,
    new Vector3(patch.scale, patch.scale, patch.scale))
}
