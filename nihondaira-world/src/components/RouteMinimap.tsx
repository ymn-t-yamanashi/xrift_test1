import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import type { Group, Vector3 } from 'three'
import { HISTORIC_TOLL_SITES, PREVIOUS_ROUTE_START_OFFSET_METERS, ROAD_CENTERLINE_POINTS, ROUTE_POINTS, TUNNEL } from '../route'

interface RouteMinimapProps {
  worldRootRef: RefObject<Group | null>
}

const VIEW_WIDTH = 200
const VIEW_HEIGHT = 150
const VIEW_PADDING = 12

const ROUTE_BOUNDS = ROAD_CENTERLINE_POINTS.reduce(
  (bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    maxX: Math.max(bounds.maxX, point.x),
    minZ: Math.min(bounds.minZ, point.z),
    maxZ: Math.max(bounds.maxZ, point.z),
  }),
  { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity },
)

const MAP_SCALE = Math.min(
  (VIEW_WIDTH - VIEW_PADDING * 2) / (ROUTE_BOUNDS.maxX - ROUTE_BOUNDS.minX),
  (VIEW_HEIGHT - VIEW_PADDING * 2) / (ROUTE_BOUNDS.maxZ - ROUTE_BOUNDS.minZ),
)
const MAP_OFFSET_X = (VIEW_WIDTH - (ROUTE_BOUNDS.maxX - ROUTE_BOUNDS.minX) * MAP_SCALE) / 2
const MAP_OFFSET_Y = (VIEW_HEIGHT - (ROUTE_BOUNDS.maxZ - ROUTE_BOUNDS.minZ) * MAP_SCALE) / 2

const ROUTE_NICKNAMES = [
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 200, name: 'アンデス直線' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 200, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 400, name: 'S字' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 400, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 500, name: '小おでん' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 500, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 700, name: 'おでん屋コーナー' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 700, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 900, name: 'Z2コーナー' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 900, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 1100, name: 'ヘアピン' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 1100, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 1400, name: '２輪スリップ' },
  { fromMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 2000, toMeters: PREVIOUS_ROUTE_START_OFFSET_METERS + 2301, name: '料金所跡最終コーナー' },
] as const

const getRoutePointAtDistance = (distanceMeters: number) => {
  const index = ROAD_CENTERLINE_POINTS.findIndex((point, pointIndex) => pointIndex < ROAD_CENTERLINE_POINTS.length - 1
    && point.distanceMeters <= distanceMeters
    && ROAD_CENTERLINE_POINTS[pointIndex + 1].distanceMeters >= distanceMeters)
  const boundedIndex = index < 0 ? ROAD_CENTERLINE_POINTS.length - 2 : index
  const start = ROAD_CENTERLINE_POINTS[boundedIndex]
  const end = ROAD_CENTERLINE_POINTS[boundedIndex + 1]
  const fraction = (distanceMeters - start.distanceMeters) / (end.distanceMeters - start.distanceMeters)
  return {
    x: start.x + (end.x - start.x) * fraction,
    z: start.z + (end.z - start.z) * fraction,
  }
}

const getRouteDistance = (x: number, z: number) => {
  let nearestDistanceSquared = Number.POSITIVE_INFINITY
  let routeDistance = 0

  for (let index = 0; index < ROAD_CENTERLINE_POINTS.length - 1; index += 1) {
    const startPoint = ROAD_CENTERLINE_POINTS[index]
    const endPoint = ROAD_CENTERLINE_POINTS[index + 1]
    const dx = endPoint.x - startPoint.x
    const dz = endPoint.z - startPoint.z
    const lengthSquared = dx * dx + dz * dz
    const fraction = lengthSquared === 0
      ? 0
      : Math.min(1, Math.max(0, ((x - startPoint.x) * dx + (z - startPoint.z) * dz) / lengthSquared))
    const nearestX = startPoint.x + dx * fraction
    const nearestZ = startPoint.z + dz * fraction
    const distanceSquared = (x - nearestX) ** 2 + (z - nearestZ) ** 2

    if (distanceSquared < nearestDistanceSquared) {
      nearestDistanceSquared = distanceSquared
      routeDistance = startPoint.distanceMeters
        + (endPoint.distanceMeters - startPoint.distanceMeters) * fraction
    }
  }

  return routeDistance
}

const toMapPosition = (x: number, z: number) => {
  const mapX = Math.min(ROUTE_BOUNDS.maxX, Math.max(ROUTE_BOUNDS.minX, x))
  const mapZ = Math.min(ROUTE_BOUNDS.maxZ, Math.max(ROUTE_BOUNDS.minZ, z))

  return {
    x: MAP_OFFSET_X + (mapX - ROUTE_BOUNDS.minX) * MAP_SCALE,
    y: MAP_OFFSET_Y + (ROUTE_BOUNDS.maxZ - mapZ) * MAP_SCALE,
  }
}

export const RouteMinimap = ({ worldRootRef }: RouteMinimapProps) => {
  const camera = useThree((state) => state.camera)
  const markerRef = useRef<SVGCircleElement>(null)
  const nicknameRef = useRef<HTMLSpanElement>(null)
  const distanceRef = useRef<HTMLSpanElement>(null)
  const cameraWorldPosition = useRef<Vector3 | null>(null)
  const routePolyline = useMemo(
    () => ROAD_CENTERLINE_POINTS.map((point) => {
      const mapPoint = toMapPosition(point.x, point.z)
      return `${mapPoint.x.toFixed(2)},${mapPoint.y.toFixed(2)}`
    }).join(' '),
    [],
  )
  const start = toMapPosition(ROUTE_POINTS[0].x, ROUTE_POINTS[0].z)
  const endPoint = ROUTE_POINTS[ROUTE_POINTS.length - 1]
  const end = toMapPosition(endPoint.x, endPoint.z)
  const tunnelStartWorld = getRoutePointAtDistance(TUNNEL.fromMeters)
  const tunnelEndWorld = getRoutePointAtDistance(TUNNEL.toMeters)
  const tunnelStart = toMapPosition(tunnelStartWorld.x, tunnelStartWorld.z)
  const tunnelEnd = toMapPosition(tunnelEndWorld.x, tunnelEndWorld.z)

  useFrame(() => {
    const worldRoot = worldRootRef.current
    const marker = markerRef.current
    if (!worldRoot || !marker) return

    cameraWorldPosition.current ??= camera.position.clone()
    worldRoot.updateWorldMatrix(true, false)
    camera.getWorldPosition(cameraWorldPosition.current)
    const playerPosition = worldRoot.worldToLocal(cameraWorldPosition.current)
    const mapPoint = toMapPosition(playerPosition.x, playerPosition.z)
    marker.setAttribute('cx', mapPoint.x.toFixed(2))
    marker.setAttribute('cy', mapPoint.y.toFixed(2))

    const distanceMeters = getRouteDistance(playerPosition.x, playerPosition.z)
    const kilometerPostMeters = Math.round(distanceMeters / 100) * 100
    const kilometerPost = `${(kilometerPostMeters / 1000).toFixed(1)}km`
    const nickname = ROUTE_NICKNAMES.find(({ fromMeters, toMeters }) =>
      distanceMeters >= fromMeters && distanceMeters < toMeters,
    )?.name ?? '通称未確認'

    const nicknameLabel = nicknameRef.current
    if (nicknameLabel && nicknameLabel.textContent !== nickname) nicknameLabel.textContent = nickname
    const distanceLabel = distanceRef.current
    if (distanceLabel && distanceLabel.textContent !== kilometerPost) distanceLabel.textContent = kilometerPost
  })

  return (
    <Html fullscreen pointerEvents="none" zIndexRange={[100, 0]}>
      <aside
        aria-label="日本平パークウェイのミニマップ"
        style={{
          position: 'absolute',
          top: 'max(12px, env(safe-area-inset-top))',
          right: 'max(12px, env(safe-area-inset-right))',
          width: 'min(42vw, 176px)',
          boxSizing: 'border-box',
          padding: '10px',
          border: '1px solid rgba(26, 46, 68, 0.18)',
          borderRadius: '12px',
          background: 'rgba(250, 252, 255, 0.94)',
          boxShadow: '0 4px 18px rgba(17, 31, 48, 0.2)',
          color: '#24364a',
          fontFamily: 'system-ui, sans-serif',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '7px',
            padding: '0 2px 7px',
            fontSize: '12px',
            fontWeight: 700,
            lineHeight: 1.2,
          }}
        >
          <span
            aria-hidden="true"
            style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#dc3545', flex: '0 0 auto' }}
          />
          <span>現在位置</span>
        </div>
        <svg
          role="img"
          aria-label="静岡側の代表区間と現在位置"
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          style={{ display: 'block', width: '100%', height: 'auto', overflow: 'visible' }}
        >
          <rect x="0" y="0" width={VIEW_WIDTH} height={VIEW_HEIGHT} rx="8" fill="#eaf0f4" />
          <polyline
            points={routePolyline}
            fill="none"
            stroke="#fff"
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points={routePolyline}
            fill="none"
            stroke="#51677c"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx={start.x} cy={start.y} r="3.5" fill="#267a55" stroke="#fff" strokeWidth="1.5" />
          <circle cx={end.x} cy={end.y} r="3.5" fill="#326ca8" stroke="#fff" strokeWidth="1.5" />
          <line x1={tunnelStart.x} y1={tunnelStart.y} x2={tunnelEnd.x} y2={tunnelEnd.y} stroke="#c17b28" strokeWidth="5" strokeLinecap="round" />
          {HISTORIC_TOLL_SITES.map((site) => {
            const marker = toMapPosition(site.x, site.z)
            return (
              <circle key={`toll-site-${site.id}`} cx={marker.x} cy={marker.y} r="3.5" fill="#d47b23" stroke="#fff" strokeWidth="1.5">
                <title>{site.name}の旧料金所跡{site.status === 'approximate' ? '（位置推定）' : ''}</title>
              </circle>
            )
          })}
          <circle ref={markerRef} cx={start.x} cy={start.y} r="5" fill="#dc3545" stroke="#fff" strokeWidth="2" />
        </svg>
        <div
          aria-label="現在位置とキロポスト"
          style={{
            display: 'grid',
            gap: '4px',
            padding: '7px 2px 2px',
            fontSize: '11px',
            lineHeight: 1.3,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
            <span>区間通称</span>
            <strong ref={nicknameRef} style={{ textAlign: 'right' }}>通称未確認</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
            <span>起点から</span>
            <strong><span ref={distanceRef}>0.0km</span>（暫定）</strong>
          </div>
          <small style={{ color: '#526577', fontSize: '9px' }}>通称位置は模式図からの推定。実標識番号ではありません。</small>
        </div>
        <footer
          style={{
            display: 'grid',
            gap: '3px',
            padding: '6px 2px 0',
            color: '#34495e',
            fontSize: '9px',
            lineHeight: 1.25,
          }}
        >
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'inherit', pointerEvents: 'auto' }}
          >
            © OpenStreetMap contributors · ODbL 1.0
          </a>
          <a
            href="https://maps.gsi.go.jp/development/ichiran.html"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'inherit', pointerEvents: 'auto' }}
          >
            標高: 国土地理院 DEM5A（加工）
          </a>
        </footer>
      </aside>
    </Html>
  )
}
