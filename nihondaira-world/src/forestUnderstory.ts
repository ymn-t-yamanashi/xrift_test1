import { BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, LOD, Matrix4, Object3D, Vector3, type Material } from 'three'
import { groupSpatialInstances, type SpatialInstance } from './spatialInstances'
import { cacheStaticLodTransforms } from './staticLodTransforms'
import { createDistanceLodHierarchy } from './spatialLodHierarchy'

export const UNDERSTORY_CELL_METERS = 32
export const UNDERSTORY_NEAR_METERS = 20
export const UNDERSTORY_END_METERS = 68

const variation = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 4.23) * 43758.5453
  return value - Math.floor(value)
}

// 羽状の葉を弧に沿って配置する。遠距離では小葉を簡略化する。
export const createFernGeometry = (simple = false) => {
  const positions: number[] = [], colors: number[] = []
  const stemColor = new Color('#647345'), baseColor = new Color('#4a6537'), tipColor = new Color('#839650')
  const vertex = (p: Vector3, color: Color) => {
    positions.push(p.x, p.y, p.z)
    colors.push(color.r, color.g, color.b)
  }
  const triangle = (a: Vector3, b: Vector3, c: Vector3, color: Color) => {
    vertex(a, color); vertex(b, color); vertex(c, color)
  }
  for (let frond = 0; frond < 7; frond += 1) {
    const angle = frond * 2.39996
    const forward = new Vector3(Math.cos(angle), 0, Math.sin(angle))
    const side = new Vector3(-Math.sin(angle), 0, Math.cos(angle))
    const length = 0.46 + variation(frond + 31) * 0.24
    const height = 0.26 + variation(frond + 37) * 0.17
    const spine = (t: number) => forward.clone().multiplyScalar(length * t)
      .add(new Vector3(0, 0.015 + height * Math.sin(t * Math.PI) + 0.15 * t, 0))
    const segments = simple ? 3 : 6
    for (let segment = 0; segment < segments; segment += 1) {
      const a = spine(segment / segments), b = spine((segment + 1) / segments)
      const w = 0.009 * (1 - segment / segments * 0.7)
      const left = a.clone().addScaledVector(side, -w), right = a.clone().addScaledVector(side, w)
      const nextLeft = b.clone().addScaledVector(side, -w * 0.8), nextRight = b.clone().addScaledVector(side, w * 0.8)
      triangle(left, right, nextLeft, stemColor)
      triangle(right, nextRight, nextLeft, stemColor)
    }
    const pairs = simple ? 3 : 6
    for (let pair = 0; pair < pairs; pair += 1) for (const sign of [-1, 1]) {
      const t = 0.18 + pair / pairs * 0.77 + (sign > 0 ? 0.025 : 0)
      const start = spine(t)
      const size = length * (0.12 + 0.14 * Math.sin(t * Math.PI)) * (1 - t * 0.35)
      const tip = start.clone().addScaledVector(side, sign * size).addScaledVector(forward, size * 0.62)
        .add(new Vector3(0, size * 0.10, 0))
      const middle = start.clone().lerp(tip, 0.48)
      const left = middle.clone().addScaledVector(forward, -size * 0.20)
      const right = middle.clone().addScaledVector(forward, size * 0.20)
      const ridge = middle.clone().add(new Vector3(0, size * 0.08, 0))
      const color = baseColor.clone().lerp(tipColor, 0.18 + t * 0.48 + variation(frond * 19 + pair) * 0.12)
      if (simple) {
        triangle(start, left, tip, color); triangle(start, tip, right, color)
      } else {
        triangle(start, left, ridge, color); triangle(left, tip, ridge, color)
        triangle(tip, right, ridge, color); triangle(right, start, ridge, color)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

// 林床の小さな草株をまとめ、株の間に地面が見える形にする。
export const createForestGrassGeometry = (simple = false) => {
  const positions: number[] = [], colors: number[] = []
  const base = new Color('#455d32'), tip = new Color('#82924c')
  const vertex = (p: Vector3, color: Color) => {
    positions.push(p.x, p.y, p.z); colors.push(color.r, color.g, color.b)
  }
  const tufts = simple ? 3 : 5, blades = simple ? 4 : 6
  for (let tuft = 0; tuft < tufts; tuft += 1) {
    const angle = tuft * 2.39996
    const root = new Vector3(Math.cos(angle) * 0.33, 0, Math.sin(angle) * 0.33)
    for (let blade = 0; blade < blades; blade += 1) {
      const seed = tuft * 31 + blade * 7
      const direction = blade * Math.PI * 2 / blades + angle
      const forward = new Vector3(Math.cos(direction), 0, Math.sin(direction))
      const side = new Vector3(-Math.sin(direction), 0, Math.cos(direction))
      const start = root.clone().addScaledVector(forward, 0.015 + variation(seed + 1) * 0.025).setY(-0.18)
      const height = 0.14 + variation(seed + 2) * 0.20
      const end = start.clone().addScaledVector(forward, 0.07 + variation(seed + 3) * 0.12)
        .setY(height)
      const width = 0.013 + variation(seed + 4) * 0.011
      const left = start.clone().addScaledVector(side, -width), right = start.clone().addScaledVector(side, width)
      const mid = start.clone().lerp(end, 0.56)
      const ml = mid.clone().addScaledVector(side, -width * 0.40), mr = mid.clone().addScaledVector(side, width * 0.40)
      const top = base.clone().lerp(tip, 0.65 + variation(seed + 5) * 0.35)
      if (simple) {
        vertex(left, base); vertex(right, base); vertex(end, top)
        continue
      }
      vertex(left, base); vertex(right, base); vertex(mr, top)
      vertex(left, base); vertex(mr, top); vertex(ml, top)
      vertex(ml, top); vertex(mr, top); vertex(end, top)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

// 樹木周辺の林床を推定配置する。実際のシダの分布を示すものではない。
export const createForestUnderstory = (
  trees: readonly { x: number; z: number }[],
  getGround: (x: number, z: number, scale: number) => number | null,
) => {
  const plants: Array<{ x: number; y: number; z: number; scale: number; yaw: number; shade: number }> = []
  for (const tree of trees) {
    const seed = tree.x * 0.37 + tree.z * 0.61
    const patch = (Math.sin(tree.x / 17 + 0.7) * Math.cos(tree.z / 21) + 1) / 2
    const count = Math.floor(variation(seed + 3) * 3 + patch * 2)
    for (let i = 0; i < count; i += 1) {
      const angle = variation(seed + i * 13 + 7) * Math.PI * 2
      const radius = 0.85 + variation(seed + i * 13 + 11) * 2.4
      const x = tree.x + Math.cos(angle) * radius, z = tree.z + Math.sin(angle) * radius
      const scale = 0.68 + variation(seed + i * 13 + 17) * 0.55
      const y = getGround(x, z, scale)
      if (y === null) continue
      plants.push({ x, y: y - 0.035, z, scale, yaw: variation(seed + i * 13 + 23) * Math.PI * 2,
        shade: 0.78 + variation(seed + i * 13 + 29) * 0.22 })
    }
  }
  return plants
}

export const createForestGrassPatches = (
  trees: readonly { x: number; z: number }[],
  getGround: (x: number, z: number, scale: number) => number | null,
) => {
  const patches: Array<{ x: number; y: number; z: number; scale: number; yaw: number; shade: number }> = []
  for (const tree of trees) {
    const seed = tree.x * 0.53 + tree.z * 0.29
    const count = 2 + Math.floor(variation(seed + 101) * 4)
    for (let i = 0; i < count; i += 1) {
      const angle = variation(seed + i * 17 + 103) * Math.PI * 2
      const radius = 1.0 + variation(seed + i * 17 + 107) * 3.6
      const x = tree.x + Math.cos(angle) * radius, z = tree.z + Math.sin(angle) * radius
      const scale = 0.75 + variation(seed + i * 17 + 109) * 0.55
      const y = getGround(x, z, scale)
      if (y === null) continue
      patches.push({ x, y: y - 0.035, z, scale, yaw: variation(seed + i * 17 + 113) * Math.PI * 2,
        shade: 0.75 + variation(seed + i * 17 + 127) * 0.25 })
    }
  }
  return patches
}

export const createUnderstoryLodCell = (
  entries: readonly SpatialInstance[], near: BufferGeometry, far: BufferGeometry, material: Material,
  nearDistance = UNDERSTORY_NEAR_METERS, endDistance = UNDERSTORY_END_METERS,
) => {
  if (!entries.length) throw new RangeError('林床区画には配置が必要です')
  if (!Number.isFinite(nearDistance) || !Number.isFinite(endDistance) || nearDistance <= 0 || endDistance <= nearDistance) {
    throw new RangeError('林床の表示距離が不正です')
  }
  const center = new Vector3()
  for (const { matrix } of entries) center.add(new Vector3().setFromMatrixPosition(matrix))
  center.divideScalar(entries.length)
  let radius = 0
  const meshes = [near, far].map((geometry) => new InstancedMesh(geometry, material, entries.length))
  const localMatrices = new Float32Array(entries.length * 16), local = new Matrix4()
  entries.forEach(({ matrix, color }, i) => {
    const position = new Vector3().setFromMatrixPosition(matrix)
    radius = Math.max(radius, position.distanceTo(center))
    local.copy(matrix)
    local.elements[12] -= center.x; local.elements[13] -= center.y; local.elements[14] -= center.z
    local.toArray(localMatrices, i * 16)
    for (const mesh of meshes) {
      mesh.setMatrixAt(i, local)
      if (color) mesh.setColorAt(i, color)
    }
  })
  for (const mesh of meshes) {
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
  }
  const lod = new LOD()
  lod.position.copy(center)
  const group = new Group()
  group.add(...meshes)
  lod.addLevel(group, 0)
  // 区画全体が表示距離を離れたときだけ更新を省く。
  lod.addLevel(new Object3D(), endDistance + radius)
  const states = new Uint8Array(entries.length).fill(255)
  const inverse = new Matrix4(), cameraPosition = new Vector3(), lastPosition = new Vector3(Infinity, Infinity, Infinity)
  const white = new Color(0xffffff)
  let outside = false
  const updateLevels = lod.update.bind(lod)
  lod.update = (camera) => {
    updateLevels(camera)
    if (lod.getCurrentLevel() !== 0) {
      if (!outside) {
        states.fill(2)
        lastPosition.set(Infinity, Infinity, Infinity)
        outside = true
      }
      return
    }
    const returnedFromOutside = outside
    outside = false
    inverse.copy(lod.matrixWorld).invert()
    cameraPosition.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse)
    if (cameraPosition.equals(lastPosition)) return
    lastPosition.copy(cameraPosition)
    let changed = returnedFromOutside
    for (let i = 0; i < entries.length; i++) {
      const previous = states[i]
      const nearLimit = nearDistance * (previous === 1 || previous === 2 ? 0.88 : 1)
      const endLimit = endDistance * (previous === 2 ? 0.88 : 1)
      const at = i * 16
      const dx = cameraPosition.x - localMatrices[at + 12], dy = cameraPosition.y - localMatrices[at + 13]
      const dz = cameraPosition.z - localMatrices[at + 14]
      const distance = dx * dx + dy * dy + dz * dz
      const state = distance < nearLimit * nearLimit ? 0 : distance < endLimit * endLimit ? 1 : 2
      if (state !== previous) { states[i] = state; changed = true }
    }
    if (!changed) return
    let nearCount = 0, farCount = 0
    for (let i = 0; i < entries.length; i++) {
      if (states[i] === 2) continue
      const mesh = meshes[states[i]], index = states[i] === 0 ? nearCount++ : farCount++
      mesh.setMatrixAt(index, local.fromArray(localMatrices, i * 16))
      if (mesh.instanceColor) mesh.setColorAt(index, entries[i].color ?? white)
    }
    meshes[0].count = nearCount; meshes[1].count = farCount
    for (const mesh of meshes) {
      mesh.visible = mesh.count > 0
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
  return cacheStaticLodTransforms(lod)
}

// 林床の小区画をまとめて、遠方の探索を省く。
export const createUnderstoryLodHierarchy = (
  entries: readonly SpatialInstance[], near: BufferGeometry, far: BufferGeometry, material: Material,
  cellSize = UNDERSTORY_CELL_METERS, nearDistance = UNDERSTORY_NEAR_METERS, endDistance = UNDERSTORY_END_METERS,
) => {
  const coarseSize = cellSize * Math.max(1, Math.ceil(128 / cellSize))
  const cells = groupSpatialInstances(entries, cellSize)
    .map(({ entries: cell }) => createUnderstoryLodCell(cell, near, far, material, nearDistance, endDistance))
  return createDistanceLodHierarchy(cells, coarseSize)
}

export const disposeUnderstoryLodCell = (lod: LOD) => {
  for (const { object } of lod.levels) object.traverse(child => { if (child instanceof InstancedMesh) child.dispose() })
}
