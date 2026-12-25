import { BufferGeometry, Color, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from 'three'
import { OSM_BUILDING_FOOTPRINTS } from './osmBuildingData'
import { PLATEAU_BUILDINGS } from './plateauBuildingData'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { DIGITAL_TOWER_POSITION, DIGITAL_TOWER_SITE_RADIUS } from './digitalTower'
import { ROAD_CENTERLINE_POINTS, type RoadPoint } from './route'
import { ROAD_RENDER_POINTS } from './roadGeometry'
import { getRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { getSummitParkingLayout, isInsideSummitParkingFootprint } from './summitFacilities'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'
import { getBuildingRoofLayout, getObservedBuildingRoofHeight } from './buildingRoof'
import { SHIZUOKA_BUILDING_ROOFS } from './shizuokaBuildingRoofs'
import { getBuildingRooftopEquipment } from './buildingRooftop'
import { BUILDING_SURFACE_PERIOD_METERS } from './buildingSurface'
import { BUILDING_FACADE_SURFACE_PERIOD_METERS } from './buildingFacadeSurface'
import { SHIZUOKA_ROAD_ELEVATION_DATUM } from './shizuokaRoadProfile'
import { getBuildingEntrance, getBuildingStairRailSegments } from './buildingEntrance'
import { BUILDING_WINDOW_DETAIL_ROAD_DISTANCE, createWindowTerrainIndex, getBuildingWindowRecess,
  getRenderedWindowTerrainMaximum, getWindowTerrainMaximum, isBuildingWindowClear } from './buildingWindowClearance'
import { finishIncrementalBuild, runIncrementalBuild } from './incrementalBuild'

type XY = readonly [number, number]
interface BuildingSite {
  id: number; kind: string; outline: readonly XY[]; area: number; floors: number
  usages: readonly string[]
  heightMeters: number; source: 'plateau' | 'osm'
  solidBaseElevationMeters?: number
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
}

export interface MappedBuildingBounds {
  minX: number; maxX: number; minZ: number; maxZ: number
}

const signedArea = (p: readonly XY[]) => p.reduce((sum, a, i) => {
  const b = p[(i + 1) % p.length]
  return sum + a[0] * b[1] - b[0] * a[1]
}, 0) / 2

const distanceToOutline = (x: number, z: number, p: readonly XY[]) => {
  let inside = false, nearest = Infinity
  for (let i = 0; i < p.length; i += 1) {
    const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length]
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
    const dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    nearest = Math.min(nearest, Math.hypot(x - ax - t * dx, z - az - t * dz))
  }
  return inside ? 0 : nearest
}

const outlinesOverlap = (a: readonly XY[], b: readonly XY[]) => {
  if (a.some(([x, z]) => distanceToOutline(x, z, b) < 0.01)
    || b.some(([x, z]) => distanceToOutline(x, z, a) < 0.01)) return true
  const cross = (p: XY, q: XY, r: XY) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return a.some((p, i) => b.some((q, j) => {
    const r = a[(i + 1) % a.length], s = b[(j + 1) % b.length]
    return cross(p, r, q) * cross(p, r, s) < 0 && cross(q, s, p) * cross(q, s, r) < 0
  }))
}

let sites: BuildingSite[] | undefined
const cells = new Map<string, BuildingSite[]>()
const CELL = 64

// 道路、山頂駐車場、塔と重なる外形は既存設備を優先する。
export const getMappedBuildingSites = () => {
  if (sites) return sites
  const index = getRouteSegmentIndex(ROAD_CENTERLINE_POINTS)
  const parking = getSummitParkingLayout(ROAD_RENDER_POINTS)
  sites = []
  const entries = [
    ...PLATEAU_BUILDINGS.map(entry => ({ ...entry, kind: 'plateau', source: 'plateau' as const })),
    ...OSM_BUILDING_FOOTPRINTS.map(entry => ({ ...entry, source: 'osm' as const })),
  ]
  for (const entry of entries) {
    const outline: readonly XY[] = entry.outline
    // 同じ建物のOSM外形は、PLATEAUの外形を採用した場合に除外する。
    if (entry.source === 'osm' && sites.some(site => site.source === 'plateau' && outlinesOverlap(outline, site.outline))) continue
    const area = Math.abs(signedArea(outline))
    if (distanceToOutline(DIGITAL_TOWER_POSITION.x, DIGITAL_TOWER_POSITION.z, outline) < DIGITAL_TOWER_SITE_RADIUS + 1) continue
    if (distanceToOutline(parking.centerX, parking.centerZ, outline) < 0.01) continue
    let clear = true
    for (let i = 0; i < outline.length && clear; i += 1) {
      const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % outline.length]
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2))
      for (let j = 0; j <= steps; j += 1) {
        const x = ax + (bx - ax) * j / steps, z = az + (bz - az) * j / steps
        const road = getNearestRouteProjection(x, z, ROAD_CENTERLINE_POINTS, index)
        if (road.nearestDistance < getRoadSurfaceWidthAtDistance(road.nearestDistanceMeters) / 2 + 2
          || isInsideSummitParkingFootprint(x, z, parking, 1)) { clear = false; break }
      }
    }
    if (!clear) continue
    const xs = outline.map(([x]) => x), zs = outline.map(([, z]) => z)
    const bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
    // 階数の記録がないため外形面積から控えめな仮の高さを設定する。
    const floors = entry.source === 'plateau' ? entry.floors
      : entry.kind === 'train_station' || area > 600 ? 3 : entry.kind === 'retail' || area > 180 ? 2 : 1
    const heightMeters = entry.source === 'plateau' ? entry.heightMeters : floors * 3.15
    const usages = entry.source === 'plateau' ? entry.usages : []
    const site: BuildingSite = { id: entry.id, kind: entry.kind, outline, area, floors, heightMeters, usages, source: entry.source, bounds,
      solidBaseElevationMeters: entry.source === 'plateau' ? entry.solidBaseElevationMeters : undefined }
    sites.push(site)
    for (let cx = Math.floor(bounds.minX / CELL); cx <= Math.floor(bounds.maxX / CELL); cx += 1) {
      for (let cz = Math.floor(bounds.minZ / CELL); cz <= Math.floor(bounds.maxZ / CELL); cz += 1) {
        const key = `${cx}:${cz}`, bucket = cells.get(key)
        if (bucket) bucket.push(site)
        else cells.set(key, [site])
      }
    }
  }
  return sites
}

// Only build footprints that overlap the active terrain window.
export const getMappedBuildingSitesInBounds = (bounds: MappedBuildingBounds) => {
  const allSites = getMappedBuildingSites()
  const candidates = new Set<BuildingSite>()
  const minCellX = Math.floor(bounds.minX / CELL), maxCellX = Math.floor(bounds.maxX / CELL)
  const minCellZ = Math.floor(bounds.minZ / CELL), maxCellZ = Math.floor(bounds.maxZ / CELL)
  for (let x = minCellX; x <= maxCellX; x += 1) for (let z = minCellZ; z <= maxCellZ; z += 1) {
    for (const site of cells.get(`${x}:${z}`) ?? []) {
      if (site.bounds.maxX >= bounds.minX && site.bounds.minX <= bounds.maxX
        && site.bounds.maxZ >= bounds.minZ && site.bounds.minZ <= bounds.maxZ) candidates.add(site)
    }
  }
  return allSites.filter(site => candidates.has(site))
}

// 樹冠や低木が建物へ入り込まないよう、外形とその周囲を調べる。
export const isNearMappedBuilding = (x: number, z: number, margin = 0, excludeId?: number) => {
  getMappedBuildingSites()
  for (let cx = Math.floor((x - margin) / CELL); cx <= Math.floor((x + margin) / CELL); cx += 1) {
    for (let cz = Math.floor((z - margin) / CELL); cz <= Math.floor((z + margin) / CELL); cz += 1) {
      for (const site of cells.get(`${cx}:${cz}`) ?? []) {
        if (site.id !== excludeId && distanceToOutline(x, z, site.outline) <= margin) return true
      }
    }
  }
  return false
}

type Vertex = readonly [number, number, number]
// 急斜面で外形の補間が地表を上回る箇所にも基礎を届かせる。
export const BUILDING_FOUNDATION_DEPTH_METERS = 4.5

// 用途が分かる商業・公共施設と、用途不明の大規模建物に控えめな外壁仕上げを使う。
export const usesBuildingFacadeSurface = (site: Pick<BuildingSite, 'source' | 'usages' | 'area' | 'heightMeters'>) =>
  site.source === 'plateau' && (
    (site.usages.length > 0 && site.usages.every(usage => ['401', '402', '403', '404', '421', '422'].includes(usage)))
    || (site.usages.length === 1 && site.usages[0] === '461' && site.area >= 350 && site.heightMeters >= 6.5)
  )

// 道路縦断と同じ基準へ変換し、斜面上側では最大半階分だけ地中への重なりを許す。
export const getMappedBuildingBaseHeight = (
  site: BuildingSite, highest: number, points: readonly RoadPoint[], index: RouteSegmentIndexNode,
) => {
  if (site.solidBaseElevationMeters === undefined) return highest + 0.15
  const x = (site.bounds.minX + site.bounds.maxX) / 2, z = (site.bounds.minZ + site.bounds.maxZ) / 2
  const distance = getNearestRouteProjection(x, z, points, index).nearestDistanceMeters
  // 公開地表の起点標高と道路縦断の起終点補正を使用する。
  const datum = SHIZUOKA_ROAD_ELEVATION_DATUM
  const sourceBase = site.solidBaseElevationMeters - datum.originMeters + datum.endCorrectionMeters * distance / datum.lengthMeters
  const overlap = Math.min(1.5, site.heightMeters / site.floors / 2)
  return Math.min(highest + 0.15, Math.max(sourceBase, highest - overlap))
}

// PLATEAUのLOD1高さを保ち、住宅の屋根形状など未記録の細部を推定する。
const createMappedBuildingGeometrySteps = function* (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode, terrainSurfaces?: readonly BufferGeometry[],
  bounds?: MappedBuildingBounds,
): Generator<void, { body: BufferGeometry; glass: BufferGeometry }, undefined> {
  const body = { positions: [] as number[], colors: [] as number[], indices: [] as number[], uvs: [] as number[] }
  const glass = { positions: [] as number[], colors: [] as number[], indices: [] as number[], uvs: [] as number[] }
  const facadeIndices: number[] = []
  const face = (target: typeof body, vertices: readonly Vertex[], color: Color, triangles: readonly number[][],
    indices = target.indices, coordinates?: readonly XY[]) => {
    const first = target.positions.length / 3
    const [a, b, c] = vertices
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const horizontal = Math.abs(normal[1]) > Math.max(Math.abs(normal[0]), Math.abs(normal[2]))
    for (const [i, p] of vertices.entries()) {
      target.positions.push(...p); target.colors.push(color.r, color.g, color.b)
      const scale = BUILDING_SURFACE_PERIOD_METERS
      if (coordinates) target.uvs.push(...coordinates[i])
      else target.uvs.push((horizontal || Math.abs(normal[2]) >= Math.abs(normal[0]) ? p[0] : p[2]) / scale,
        (horizontal ? p[2] : p[1]) / scale)
    }
    for (const tri of triangles) indices.push(...tri.map((i) => first + i))
  }
  const quad = (target: typeof body, vertices: readonly Vertex[], color: Color) =>
    face(target, vertices, color, [[0, 1, 2], [0, 2, 3]])
  const wallColors = ['#a8a395', '#b5ad9c', '#999c94', '#b4aca2']
  const roofColors = ['#676a65', '#68635b', '#73746d']
  const windowColor = new Color('#70838a'), frameColor = new Color('#96988e')
  const skyReflection = new Color('#a4b4b7')
  const foundationColor = new Color('#858176'), foundationJoint = new Color('#77736a')
  const stairRailColor = new Color('#818783')
  const windowRevealColor = frameColor.clone().multiplyScalar(0.8)
  const equipmentWall = new Color('#a6a599'), equipmentBase = new Color('#696b65')
  const grille = new Color('#515958'), grilleSlat = new Color('#848b86')
  const sites = bounds ? getMappedBuildingSitesInBounds(bounds) : getMappedBuildingSites()
  const terrainIndex = terrainSurfaces ? createWindowTerrainIndex(terrainSurfaces, sites.map(site => site.bounds)) : null
  const ground = (x: number, z: number) => {
    const h = getTerrainHeight(x, z, points, index)
    return getTerrainPlacementHeight(x, z, points, index, h)
  }
  const bases = new Map<BuildingSite, number>()
  const getBase = (site: BuildingSite, knownHighest?: number) => {
    const cached = bases.get(site)
    if (cached !== undefined) return cached
    let highest = knownHighest ?? -Infinity
    if (knownHighest === undefined) for (let i = 0; i < site.outline.length; i++) {
      const a = site.outline[i], b = site.outline[(i + 1) % site.outline.length]
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4))
      for (let j = 0; j <= steps; j++)
        highest = Math.max(highest, ground(a[0] + (b[0] - a[0]) * j / steps, a[1] + (b[1] - a[1]) * j / steps))
    }
    const base = getMappedBuildingBaseHeight(site, highest, points, index)
    bases.set(site, base)
    return base
  }
  const windowBlocked = (strip: readonly XY[], site: BuildingSite, sill: number, head: number) => {
    const xs = strip.map(p => p[0]), zs = strip.map(p => p[1]), checked = new Set<BuildingSite>()
    for (let x = Math.floor(Math.min(...xs) / CELL); x <= Math.floor(Math.max(...xs) / CELL); x++)
      for (let z = Math.floor(Math.min(...zs) / CELL); z <= Math.floor(Math.max(...zs) / CELL); z++)
        for (const neighbor of cells.get(`${x}:${z}`) ?? []) {
          if (neighbor === site || checked.has(neighbor)) continue
          checked.add(neighbor)
          if (!outlinesOverlap(strip, neighbor.outline)) continue
          const base = getBase(neighbor)
          // 屋根の推定勾配を含め、上下に離れている窓は残す。
          if (base <= head + 0.1 && base + neighbor.heightMeters + 2 >= sill - 0.1) return true
        }
    return false
  }
  for (const site of sites) {
    yield
    const { outline } = site
    const edges: { a: XY; b: XY; length: number; bottom: number[] }[] = []
    let highest = -Infinity
    for (let i = 0; i < outline.length; i += 1) {
      const a = outline[i], b = outline[(i + 1) % outline.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
      const steps = Math.max(1, Math.ceil(length / 4)), bottom: number[] = []
      for (let j = 0; j <= steps; j += 1) {
        const h = ground(a[0] + (b[0] - a[0]) * j / steps, a[1] + (b[1] - a[1]) * j / steps)
        highest = Math.max(highest, h); bottom.push(h - BUILDING_FOUNDATION_DEPTH_METERS)
      }
      edges.push({ a, b, length, bottom })
    }
    const base = getBase(site, highest), top = base + site.heightMeters
    const observedRoof = site.source === 'plateau' ? SHIZUOKA_BUILDING_ROOFS[site.id] : undefined
    const layout = observedRoof ? null : getBuildingRoofLayout(outline, site.usages, site.heightMeters, site.floors, site.id)
    const roofAt = (x: number, z: number) => observedRoof ? getObservedBuildingRoofHeight(observedRoof, top, x, z) : top
    const eave = observedRoof ? Math.min(...outline.map(([x, z]) => roofAt(x, z))) : top - (layout?.rise ?? 0)
    const wall = new Color(wallColors[site.id % wallColors.length]), roof = new Color(roofColors[site.id % roofColors.length])
    const orientation = Math.sign(signedArea(outline))
    const roadProjection = (x: number, z: number) => getNearestRouteProjection(x, z, points, index)
    const entrance = site.area >= 50 ? getBuildingEntrance(outline, base, (eave - base) / site.floors,
      ground, (x, z) => roadProjection(x, z).nearestDistance,
      (x, z) => {
        const road = roadProjection(x, z)
        return road.nearestDistance >= getRoadSurfaceWidthAtDistance(road.nearestDistanceMeters) / 2 + 0.5
          && !isNearMappedBuilding(x, z, 0.15, site.id)
      }) : null
    if (entrance) for (const [stepIndex, step] of entrance.steps.entries()) {
      const lower = step.corners.map(([x, z]): Vertex => [x, step.bottom, z])
      const upper = step.corners.map(([x, z]): Vertex => [x, step.top, z])
      const positive = signedArea(step.corners) > 0
      const outwardQuad = (vertices: Vertex[]) => quad(body, positive ? [...vertices].reverse() : vertices, foundationColor)
      outwardQuad(upper)
      // 隣の段と重なる内部面を省き、露出する蹴上げと両側面だけを描く。
      for (const i of [1, 3]) outwardQuad([lower[i], lower[(i + 1) % 4], upper[(i + 1) % 4], upper[i]])
      const frontY = entrance.steps[stepIndex + 1]?.top ?? step.bottom
      const [a, b] = [step.corners[2], step.corners[3]]
      outwardQuad([[a[0], frontY, a[1]], [b[0], frontY, b[1]], upper[3], upper[2]])
    }
    if (entrance) for (const rail of getBuildingStairRailSegments(entrance)) {
      const start = new Vector3(...rail.from), end = new Vector3(...rail.to)
      const direction = end.clone().sub(start).normalize()
      const axis = Math.abs(direction.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)
      const u = direction.clone().cross(axis).normalize(), v = direction.clone().cross(u).normalize()
      const ring = (center: Vector3, angle: number): Vertex => {
        const p = center.clone().addScaledVector(u, Math.cos(angle) * rail.radius)
          .addScaledVector(v, Math.sin(angle) * rail.radius)
        return [p.x, p.y, p.z]
      }
      const sides = 8
      for (let i = 0; i < sides; i++) {
        const a = i * Math.PI * 2 / sides, b = (i + 1) * Math.PI * 2 / sides
        quad(body, [ring(start, a), ring(start, b), ring(end, b), ring(end, a)], stairRailColor)
        face(body, [rail.from, ring(start, b), ring(start, a)], stairRailColor, [[0, 1, 2]])
        face(body, [rail.to, ring(end, a), ring(end, b)], stairRailColor, [[0, 1, 2]])
      }
    }
    if (layout) {
      const [a, b, c, d] = layout.corners.map(([x, z]): Vertex => [x, eave, z])
      const [r, s] = layout.ridge.map(([x, z]): Vertex => [x, top, z])
      // 屋根面の法線を上向きにそろえる。
      const roofFace = (vertices: readonly Vertex[]) => {
        const area = signedArea(vertices.map(([x, , z]): XY => [x, z]))
        const triangles = vertices.length === 3 ? [[0, 1, 2]] : [[0, 1, 2], [0, 2, 3]]
        face(body, vertices, roof, area > 0 ? triangles.map(t => [...t].reverse()) : triangles)
      }
      roofFace([a, d, s, r])
      roofFace([b, c, s, r])
      if (layout.kind === 'hip') {
        roofFace([a, b, r]); roofFace([c, d, s])
      } else {
        face(body, [a, b, r], wall, [[0, 1, 2]])
        face(body, [c, d, s], wall, [[0, 1, 2]])
      }
    } else {
      const roofPoints = outline.map(([x, z]): Vertex => [x, roofAt(x, z), z])
      const triangles = ShapeUtils.triangulateShape(outline.map(([x, z]) => new Vector2(x, z)), [])
      // 三角形分割の向きを上向きにそろえ、影の法線補正にも使う。
      face(body, roofPoints, roof, triangles.map(t => [...t].reverse()))
      if (site.source === 'plateau' && !observedRoof) for (const equipment of getBuildingRooftopEquipment(
        outline, site.usages, site.area, site.heightMeters, site.floors,
      )) {
        const { corners, height, kind } = equipment
        const point = (u: number, v: number, y: number): Vertex => [
          corners[0][0] + (corners[1][0] - corners[0][0]) * u + (corners[3][0] - corners[0][0]) * v,
          top + y,
          corners[0][1] + (corners[1][1] - corners[0][1]) * u + (corners[3][1] - corners[0][1]) * v,
        ]
        const ring = (y: number) => [point(0, 0, y), point(1, 0, y), point(1, 1, y), point(0, 1, y)]
        const sides = (low: number, high: number, color: Color) => {
          const a = ring(low), b = ring(high)
          for (let i = 0; i < 4; i++) quad(body, [a[(i + 1) % 4], a[i], b[i], b[(i + 1) % 4]], color)
        }
        sides(0, 0.12, equipmentBase)
        sides(0.12, height, equipmentWall)
        quad(body, ring(height).reverse(), equipmentWall)
        if (kind === 'vent') {
          // 屋上換気設備の上面に、暗い開口と細い羽根を重ねる。
          quad(glass, [point(0.1, 0.12, height + 0.01), point(0.9, 0.12, height + 0.01),
            point(0.9, 0.88, height + 0.01), point(0.1, 0.88, height + 0.01)], grille)
          for (let slat = 1; slat <= 5; slat++) {
            const u = 0.1 + slat * 0.8 / 6
            quad(glass, [point(u, 0.12, height + 0.02), point(u + 0.025, 0.12, height + 0.02),
              point(u + 0.025, 0.88, height + 0.02), point(u, 0.88, height + 0.02)], grilleSlat)
          }
        } else {
          // 階段室の扉を外壁よりわずかに前へ出す。
          quad(glass, [point(0.3, -0.005, 0.13), point(0.7, -0.005, 0.13),
            point(0.7, -0.005, height - 0.18), point(0.3, -0.005, height - 0.18)], equipmentBase)
        }
      }
    }
    for (const [edgeIndex, { a, b, length, bottom }] of edges.entries()) {
      if (length < 0.001) continue
      const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length
      const nx = dz * orientation, nz = -dx * orientation
      for (let j = 0; j < bottom.length - 1; j += 1) {
        const t0 = j / (bottom.length - 1), t1 = (j + 1) / (bottom.length - 1)
        const x0 = a[0] + dx * length * t0, z0 = a[1] + dz * length * t0
        const x1 = a[0] + dx * length * t1, z1 = a[1] + dz * length * t1
        const outward = orientation > 0 ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]]
        face(body, [[x0, bottom[j], z0], [x1, bottom[j + 1], z1], [x1, base, z1], [x0, base, z0]], foundationColor, outward)
        const wallVertices: readonly Vertex[] = [[x0, base, z0], [x1, base, z1], [x1, eave, z1], [x0, eave, z0]]
        if (usesBuildingFacadeSurface(site)) {
          const scale = BUILDING_FACADE_SURFACE_PERIOD_METERS, phase = (site.id % 7) / 7
          const u0 = phase + length * t0 / scale, u1 = phase + length * t1 / scale, v1 = (eave - base) / scale
          face(body, wallVertices, wall, outward, facadeIndices,
            [[u0, 0], [u1, 0], [u1, v1], [u0, v1]])
        } else face(body, wallVertices, wall, outward)
      }
      const edge = (t: number, y: number, inset: number): Vertex => [a[0] + dx * t - nx * inset, y, a[1] + dz * t - nz * inset]
      if (observedRoof) {
        const ya = roofAt(a[0], a[1]), yb = roofAt(b[0], b[1])
        const outward = orientation > 0 ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]]
        if (Math.max(ya, yb) > eave + 0.000001)
          face(body, [edge(0, eave, 0), edge(length, eave, 0), edge(length, yb, 0), edge(0, ya, 0)], wall, outward)
      }
      if (!layout && !observedRoof) {
        quad(body, [edge(0, top, 0), edge(length, top, 0), edge(length, top + 0.2, 0), edge(0, top + 0.2, 0)], roof)
        quad(body, [edge(0, top + 0.2, 0), edge(length, top + 0.2, 0), edge(length, top + 0.2, 0.12), edge(0, top + 0.2, 0.12)], roof)
        quad(body, [edge(0, top + 0.2, 0.12), edge(length, top + 0.2, 0.12), edge(length, top, 0.12), edge(0, top, 0.12)], roof)
      }
      // 斜面で露出する基礎に薄い水平目地を加える。
      for (let y = base - 1.2; y > Math.min(...bottom) + 0.15; y -= 1.2) {
        for (let j = 0; j < bottom.length - 1; j += 1) {
          if (Math.max(bottom[j], bottom[j + 1]) > y - 0.04) continue
          const t0 = length * j / (bottom.length - 1), t1 = length * (j + 1) / (bottom.length - 1)
          quad(body, [edge(t0, y, -0.012), edge(t1, y, -0.012), edge(t1, y + 0.035, -0.012), edge(t0, y + 0.035, -0.012)], foundationJoint)
        }
      }
      if (site.area < 50 || length < 3) continue
      const count = Math.floor(length / 2.5), width = Math.min(1.2, length / (count + 1) * 0.62)
      if (edgeIndex === entrance?.edge) {
        const mid = entrance.along, y = entrance.threshold
        quad(glass, [edge(mid - 0.48, y, -0.03), edge(mid + 0.48, y, -0.03),
          edge(mid + 0.48, y + 2.05, -0.03), edge(mid - 0.48, y + 2.05, -0.03)], frameColor)
        quad(glass, [edge(mid - 0.39, y + 0.08, -0.04), edge(mid + 0.39, y + 0.08, -0.04),
          edge(mid + 0.39, y + 1.95, -0.04), edge(mid - 0.39, y + 1.95, -0.04)], windowColor)
        quad(glass, [edge(mid + 0.26, y + 0.90, -0.08), edge(mid + 0.29, y + 0.90, -0.08),
          edge(mid + 0.29, y + 1.22, -0.08), edge(mid + 0.26, y + 1.22, -0.08)], frameColor)
      }
      const floorHeight = (eave - base) / site.floors
      if (floorHeight < 2) continue
      if (site.area > 200 && site.floors > 1) {
        const band = wall.clone().multiplyScalar(0.88)
        for (let floor = 1; floor < site.floors; floor++) {
          const y = base + floor * floorHeight
          quad(body, [edge(0, y, -0.07), edge(length, y, -0.07),
            edge(length, y + 0.12, -0.07), edge(0, y + 0.12, -0.07)], band)
          quad(body, [edge(0, y + 0.12, -0.07), edge(length, y + 0.12, -0.07),
            edge(length, y + 0.12, 0), edge(0, y + 0.12, 0)], wall)
        }
      }
      for (let floor = 0; floor < site.floors; floor += 1) for (let j = 1; j <= count; j += 1) {
        const mid = length * j / (count + 1), low = base + floor * floorHeight + Math.min(1.05, floorHeight * 0.32)
        if (edgeIndex === entrance?.edge && floor === 0 && Math.abs(mid - entrance.along) < width / 2 + 0.55) continue
        const left = mid - width / 2, right = mid + width / 2
        const at = (t: number): XY => [a[0] + dx * t, a[1] + dz * t]
        if (!isBuildingWindowClear(at(left - 0.06), at(right + 0.06), [nx, nz], low - 0.07,
          (left, right, outward) => terrainIndex ? getRenderedWindowTerrainMaximum(terrainIndex, left, right, outward)
            : getWindowTerrainMaximum(left, right, outward, points, index),
          strip => windowBlocked(strip, site, low - 0.07, low + 1.205))) continue
        const rectangle = (left: number, right: number, bottomY: number, topY: number, offset: number, color: Color) =>
          quad(glass, [edge(left, bottomY, offset), edge(right, bottomY, offset),
            edge(right, topY, offset), edge(left, topY, offset)], color)
        rectangle(left - 0.055, right + 0.055, low - 0.055, low + 1.205, -0.025, frameColor)
        const pane = windowColor.clone().multiplyScalar(0.82 + ((site.id + floor * 7 + j * 13) % 11) / 40)
        rectangle(left, right, low, low + 1.15, -0.04, pane)
        // 上側に空の色を薄く映し、窓面の平坦な色を和らげる。
        const reflected = pane.clone().lerp(skyReflection, 0.48)
        for (let k = glass.colors.length - 6; k < glass.colors.length; k += 3) {
          glass.colors[k] = reflected.r; glass.colors[k + 1] = reflected.g; glass.colors[k + 2] = reflected.b
        }
        rectangle(mid - 0.022, mid + 0.022, low, low + 1.15, -0.05, frameColor)
        const [windowX, windowZ] = at(mid)
        if (roadProjection(windowX, windowZ).nearestDistance <= BUILDING_WINDOW_DETAIL_ROAD_DISTANCE) {
          const recess = getBuildingWindowRecess(left, right, low)
          const ring = (points: typeof recess.wall) => points.map(([t, y, inset]) => edge(t, y, inset))
          const wall = ring(recess.wall), rim = ring(recess.rim), pane = ring(recess.pane)
          for (let k = 0; k < 4; k++) {
            const next = (k + 1) % 4
            quad(glass, [wall[k], wall[next], rim[next], rim[k]], frameColor)
            quad(glass, [rim[k], rim[next], pane[next], pane[k]], windowRevealColor)
          }
        }
        quad(body, [edge(left - 0.06, low - 0.07, 0), edge(right + 0.06, low - 0.07, 0),
          edge(right + 0.06, low - 0.07, -0.12), edge(left - 0.06, low - 0.07, -0.12)], wall)
        quad(body, [edge(left - 0.06, low - 0.07, -0.12), edge(right + 0.06, low - 0.07, -0.12),
          edge(right + 0.06, low - 0.13, -0.12), edge(left - 0.06, low - 0.13, -0.12)], frameColor)
      }
    }
  }
  const geometry = (data: typeof body) => {
    const result = new BufferGeometry()
    result.setAttribute('position', new Float32BufferAttribute(data.positions, 3))
    result.setAttribute('color', new Float32BufferAttribute(data.colors, 3))
    result.setAttribute('uv', new Float32BufferAttribute(data.uvs, 2))
    result.setIndex(data.indices); result.computeVertexNormals()
    return result
  }
  const facadeStart = body.indices.length
  body.indices.push(...facadeIndices)
  const bodyGeometry = geometry(body)
  bodyGeometry.addGroup(0, facadeStart, 0)
  if (facadeIndices.length) bodyGeometry.addGroup(facadeStart, facadeIndices.length, 1)
  return { body: bodyGeometry, glass: geometry(glass) }
}

export const createMappedBuildingGeometry = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode, terrainSurfaces?: readonly BufferGeometry[],
  bounds?: MappedBuildingBounds,
) => finishIncrementalBuild(createMappedBuildingGeometrySteps(points, index, terrainSurfaces, bounds))

export const createMappedBuildingGeometryInSlices = (
  points: readonly RoadPoint[], index: RouteSegmentIndexNode, terrainSurfaces?: readonly BufferGeometry[],
  bounds?: MappedBuildingBounds, options: { maxSliceMs?: number; signal?: AbortSignal } = {},
) => runIncrementalBuild(createMappedBuildingGeometrySteps(points, index, terrainSurfaces, bounds), options)
