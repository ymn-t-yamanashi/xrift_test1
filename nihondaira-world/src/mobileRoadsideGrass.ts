import {
  Box3, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry,
  Group, Mesh, MeshStandardMaterial, Sphere, Vector3, DoubleSide,
} from 'three'
import { createRoadsideGrassGeometry, type RoadsideGrassPlant } from './roadsideGrass'
import { cacheStaticMeshGroup } from './staticMeshGroup'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'
import type { RoadPoint } from './route'
import type { RouteSegmentIndexNode } from './routeSpatialIndex'

const clampByte = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 255)

// 位置は実座標を保ち、回転・倍率・色を各1バイトに収める。
export const packRoadsideGrassVariation = (plant: Pick<RoadsideGrassPlant, 'yaw' | 'scale' | 'heightScale' | 'shade'>) => [
  clampByte((plant.yaw % (Math.PI * 2)) / (Math.PI * 2)),
  clampByte((plant.scale - 0.82) / 0.42),
  clampByte((plant.heightScale - 0.75) / 0.5),
  clampByte((plant.shade - 0.78) / 0.22),
]

// 株の周囲の地表から勾配を求め、斜面でも葉の根を接地させる。
export const createRoadsideGrassSlopeSampler = (points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const height = (x: number, z: number) =>
    getTerrainPlacementHeight(x, z, points, index, getTerrainHeight(x, z, points, index))
  return (x: number, z: number): [number, number] => {
    const d = 0.25
    return [(height(x + d, z) - height(x - d, z)) / (2 * d),
      (height(x, z + d) - height(x, z - d)) / (2 * d)]
  }
}

export const packRoadsideGrassSlope = (slope: readonly [number, number]) =>
  slope.map(value => clampByte((Math.max(-4, Math.min(4, value)) + 4) / 8))

export function* createMobileRoadsideGrassCellsSteps(plants: readonly RoadsideGrassPlant[],
  getSlope: (x: number, z: number) => readonly [number, number]): Generator<void,
    { base: BufferGeometry; cells: Array<{ key: string; geometry: InstancedBufferGeometry; bounds: Box3 }> }, undefined> {
  const base = createRoadsideGrassGeometry('mobile')
  const groups = new Map<string, RoadsideGrassPlant[]>()
  for (const plant of plants) {
    const key = `${Math.floor(plant.x / 64)}:${Math.floor(plant.z / 64)}`
    const group = groups.get(key)
    if (group) group.push(plant)
    else groups.set(key, [plant])
  }
  const cells: Array<{ key: string; geometry: InstancedBufferGeometry; bounds: Box3 }> = []
  for (const [key, group] of groups) {
    const geometry = new InstancedBufferGeometry()
    for (const [name, attr] of Object.entries(base.attributes)) geometry.setAttribute(name, attr)
    const positions = new Float32Array(group.length * 3), variations = new Uint8Array(group.length * 4)
    const slopes = new Uint8Array(group.length * 2)
    const bounds = new Box3()
    for (let i = 0; i < group.length; i++) {
      const plant = group[i]
      positions.set([plant.x, plant.y, plant.z], i * 3)
      variations.set(packRoadsideGrassVariation(plant), i * 4)
      slopes.set(packRoadsideGrassSlope(getSlope(plant.x, plant.z)), i * 2)
      bounds.expandByPoint(new Vector3(plant.x, plant.y, plant.z))
      if ((i + 1) % 8 === 0) yield
    }
    bounds.expandByScalar(2)
    geometry.setAttribute('grassPosition', new InstancedBufferAttribute(positions, 3))
    geometry.setAttribute('grassVariation', new InstancedBufferAttribute(variations, 4, true))
    geometry.setAttribute('grassSlope', new InstancedBufferAttribute(slopes, 2, true))
    geometry.instanceCount = group.length
    geometry.boundingBox = bounds
    geometry.boundingSphere = bounds.getBoundingSphere(new Sphere())
    cells.push({ key, geometry, bounds })
    yield
  }
  return { base, cells }
}

export const createMobileRoadsideGrassCells = (plants: readonly RoadsideGrassPlant[],
  getSlope: (x: number, z: number) => readonly [number, number]) =>
  finishIncrementalBuild(createMobileRoadsideGrassCellsSteps(plants, getSlope))

export const createMobileRoadsideGrassCellsInSlices = (plants: readonly RoadsideGrassPlant[],
  getSlope: (x: number, z: number) => readonly [number, number],
  options: { maxSliceMs?: number; signal?: AbortSignal } = {}) =>
  runIncrementalBuild(createMobileRoadsideGrassCellsSteps(plants, getSlope), options)

// インスタンス行列を送らず、共有した葉を頂点シェーダーで配置する。
export const createMobileRoadsideGrassMaterial = () => {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide })
  material.customProgramCacheKey = () => 'mobile-roadside-grass'
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 grassPosition;
        attribute vec4 grassVariation;
        attribute vec2 grassSlope;
        mat2 grassRotation(float angle) {
          float c = cos(angle), s = sin(angle);
          return mat2(c, -s, s, c);
        }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb *= mix(0.78, 1.0, grassVariation.w);`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        objectNormal.y /= mix(0.75, 1.25, grassVariation.z);
        objectNormal.xz = grassRotation(grassVariation.x * 6.28318530718) * objectNormal.xz;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float grassScale = mix(0.82, 1.24, grassVariation.y);
        float grassDistance = length((modelMatrix * vec4(grassPosition, 1.0)).xyz - cameraPosition)
          / max(length(modelMatrix[0].xyz), 0.0001);
        grassScale *= 1.0 - smoothstep(42.0, 54.0, grassDistance);
        transformed *= vec3(grassScale, grassScale * mix(0.75, 1.25, grassVariation.z), grassScale);
        transformed.xz = grassRotation(grassVariation.x * 6.28318530718) * transformed.xz;
        transformed.y += dot(transformed.xz, grassSlope * 8.0 - 4.0)
          * (1.0 - smoothstep(-0.09, 0.2, position.y));
        transformed += grassPosition;`)
  }
  return material
}

// 遠い大区画では草の小区画まで描画探索を行わない。
export const createMobileRoadsideGrassBatches = (
  cells: ReturnType<typeof createMobileRoadsideGrassCells>['cells'], material: MeshStandardMaterial, size = 256,
) => {
  if (!Number.isFinite(size) || size <= 0) throw new RangeError('草の区画幅が不正です')
  const batches = new Map<string, { key: string; group: Group; bounds: Box3; cells: Array<{ mesh: Mesh; bounds: Box3 }> }>()
  const center = new Vector3()
  for (const { key, geometry, bounds } of cells) {
    bounds.getCenter(center)
    const batchKey = `${Math.floor(center.x / size)}:${Math.floor(center.z / size)}`
    let batch = batches.get(batchKey)
    if (!batch) {
      batch = { key: batchKey, group: new Group(), bounds: new Box3(), cells: [] }
      batches.set(batchKey, batch)
    }
    const mesh = new Mesh(geometry, material)
    mesh.name = 'roadside-grass'
    mesh.userData.cellKey = key
    batch.group.add(mesh)
    batch.bounds.union(bounds)
    batch.cells.push({ mesh, bounds })
  }
  return [...batches.values()].map(batch => ({ ...batch, restore: cacheStaticMeshGroup(batch.group) }))
}
