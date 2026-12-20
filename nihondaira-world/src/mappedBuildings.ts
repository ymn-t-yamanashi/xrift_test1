import { BufferGeometry, Color, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import { OSM_BUILDING_FOOTPRINTS } from './osmBuildingData'
import { getRoadSurfaceWidthAtDistance } from './constants'
import { DIGITAL_TOWER_POSITION, DIGITAL_TOWER_SITE_RADIUS } from './digitalTower'
import { ROAD_CENTERLINE_POINTS, type RoadPoint } from './route'
import { ROAD_RENDER_POINTS } from './roadGeometry'
import { createRouteSegmentIndex, getNearestRouteProjection, type RouteSegmentIndexNode } from './routeSpatialIndex'
import { getSummitParkingLayout, isInsideSummitParkingFootprint } from './summitFacilities'
import { getTerrainHeight } from './terrainHeight'
import { getTerrainPlacementHeight } from './terrainPlacement'

type XY = readonly [number, number]
interface BuildingSite {
  id: number; kind: string; outline: readonly XY[]; area: number; floors: number
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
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

let sites: BuildingSite[] | undefined
const cells = new Map<string, BuildingSite[]>()
const CELL = 64

// 道路、山頂駐車場、塔と重なる外形は既存設備を優先する。
export const getMappedBuildingSites = () => {
  if (sites) return sites
  const index = createRouteSegmentIndex(ROAD_CENTERLINE_POINTS)
  const parking = getSummitParkingLayout(ROAD_RENDER_POINTS)
  sites = []
  for (const entry of OSM_BUILDING_FOOTPRINTS) {
    const outline: readonly XY[] = entry.outline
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
    const floors = entry.kind === 'train_station' || area > 600 ? 3 : entry.kind === 'retail' || area > 180 ? 2 : 1
    const site = { id: entry.id, kind: entry.kind, outline, area, floors, bounds }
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

// 樹冠や低木が建物へ入り込まないよう、外形とその周囲を調べる。
export const isNearMappedBuilding = (x: number, z: number, margin = 0) => {
  getMappedBuildingSites()
  for (let cx = Math.floor((x - margin) / CELL); cx <= Math.floor((x + margin) / CELL); cx += 1) {
    for (let cz = Math.floor((z - margin) / CELL); cz <= Math.floor((z + margin) / CELL); cz += 1) {
      for (const site of cells.get(`${cx}:${cz}`) ?? []) if (distanceToOutline(x, z, site.outline) <= margin) return true
    }
  }
  return false
}

type Vertex = readonly [number, number, number]

// 外形はOSMを使用し、未記録の階高・窓・屋上縁は推定で生成する。
export const createMappedBuildingGeometry = (points: readonly RoadPoint[], index: RouteSegmentIndexNode) => {
  const body = { positions: [] as number[], colors: [] as number[], indices: [] as number[] }
  const glass = { positions: [] as number[], colors: [] as number[], indices: [] as number[] }
  const face = (target: typeof body, vertices: readonly Vertex[], color: Color, triangles: readonly number[][]) => {
    const first = target.positions.length / 3
    for (const v of vertices) { target.positions.push(...v); target.colors.push(color.r, color.g, color.b) }
    for (const tri of triangles) target.indices.push(...tri.map((i) => first + i))
  }
  const quad = (target: typeof body, vertices: readonly Vertex[], color: Color) =>
    face(target, vertices, color, [[0, 1, 2], [0, 2, 3]])
  const wallColors = ['#a8a395', '#b5ad9c', '#999c94', '#b4aca2']
  const roofColors = ['#676a65', '#68635b', '#73746d']
  const windowColor = new Color('#52636a'), frameColor = new Color('#85877e')
  for (const site of getMappedBuildingSites()) {
    const { outline } = site
    const ground = (x: number, z: number) => {
      const h = getTerrainHeight(x, z, points, index)
      return getTerrainPlacementHeight(x, z, points, index, h)
    }
    const edges: { a: XY; b: XY; length: number; bottom: number[] }[] = []
    let highest = -Infinity
    for (let i = 0; i < outline.length; i += 1) {
      const a = outline[i], b = outline[(i + 1) % outline.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
      const steps = Math.max(1, Math.ceil(length / 4)), bottom: number[] = []
      for (let j = 0; j <= steps; j += 1) {
        const h = ground(a[0] + (b[0] - a[0]) * j / steps, a[1] + (b[1] - a[1]) * j / steps)
        highest = Math.max(highest, h); bottom.push(h - 0.5)
      }
      edges.push({ a, b, length, bottom })
    }
    const base = highest + 0.15, top = base + site.floors * 3.15
    const wall = new Color(wallColors[site.id % wallColors.length]), roof = new Color(roofColors[site.id % roofColors.length])
    const orientation = Math.sign(signedArea(outline))
    const roofPoints = outline.map(([x, z]): Vertex => [x, top, z])
    const triangles = ShapeUtils.triangulateShape(outline.map(([x, z]) => new Vector2(x, z)), [])
    face(body, roofPoints, roof, triangles)
    for (const { a, b, length, bottom } of edges) {
      if (length < 0.001) continue
      const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length
      const nx = dz * orientation, nz = -dx * orientation
      for (let j = 0; j < bottom.length - 1; j += 1) {
        const t0 = j / (bottom.length - 1), t1 = (j + 1) / (bottom.length - 1)
        const x0 = a[0] + dx * length * t0, z0 = a[1] + dz * length * t0
        const x1 = a[0] + dx * length * t1, z1 = a[1] + dz * length * t1
        quad(body, [[x0, bottom[j], z0], [x1, bottom[j + 1], z1], [x1, top, z1], [x0, top, z0]], wall)
      }
      const edge = (t: number, y: number, inset: number): Vertex => [a[0] + dx * t - nx * inset, y, a[1] + dz * t - nz * inset]
      quad(body, [edge(0, top, 0), edge(length, top, 0), edge(length, top + 0.2, 0), edge(0, top + 0.2, 0)], roof)
      quad(body, [edge(0, top + 0.2, 0), edge(length, top + 0.2, 0), edge(length, top + 0.2, 0.12), edge(0, top + 0.2, 0.12)], roof)
      quad(body, [edge(0, top + 0.2, 0.12), edge(length, top + 0.2, 0.12), edge(length, top, 0.12), edge(0, top, 0.12)], roof)
      if (site.area < 50 || length < 3) continue
      const count = Math.floor(length / 2.5), width = Math.min(1.2, length / (count + 1) * 0.62)
      for (let floor = 0; floor < site.floors; floor += 1) for (let j = 1; j <= count; j += 1) {
        const mid = length * j / (count + 1), low = base + floor * 3.15 + 1.05
        const rectangle = (left: number, right: number, bottomY: number, topY: number, offset: number, color: Color) =>
          quad(glass, [edge(left, bottomY, offset), edge(right, bottomY, offset),
            edge(right, topY, offset), edge(left, topY, offset)], color)
        const left = mid - width / 2, right = mid + width / 2
        rectangle(left - 0.055, right + 0.055, low - 0.055, low + 1.205, -0.025, frameColor)
        const pane = windowColor.clone().multiplyScalar(0.82 + ((site.id + floor * 7 + j * 13) % 11) / 40)
        rectangle(left, right, low, low + 1.15, -0.04, pane)
        rectangle(mid - 0.022, mid + 0.022, low, low + 1.15, -0.05, frameColor)
      }
    }
  }
  const geometry = (data: typeof body) => {
    const result = new BufferGeometry()
    result.setAttribute('position', new Float32BufferAttribute(data.positions, 3))
    result.setAttribute('color', new Float32BufferAttribute(data.colors, 3))
    result.setIndex(data.indices); result.computeVertexNormals()
    return result
  }
  return { body: geometry(body), glass: geometry(glass) }
}
