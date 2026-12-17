import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import type { Group, Vector3 } from 'three'
import { ROUTE_POINTS } from '../route'

interface RouteMinimapProps {
  worldRootRef: RefObject<Group | null>
}

const VIEW_WIDTH = 200
const VIEW_HEIGHT = 150
const VIEW_PADDING = 12

const ROUTE_BOUNDS = ROUTE_POINTS.reduce(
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
  const cameraWorldPosition = useRef<Vector3 | null>(null)
  const routePolyline = useMemo(
    () => ROUTE_POINTS.map((point) => {
      const mapPoint = toMapPosition(point.x, point.z)
      return `${mapPoint.x.toFixed(2)},${mapPoint.y.toFixed(2)}`
    }).join(' '),
    [],
  )
  const start = toMapPosition(ROUTE_POINTS[0].x, ROUTE_POINTS[0].z)
  const endPoint = ROUTE_POINTS[ROUTE_POINTS.length - 1]
  const end = toMapPosition(endPoint.x, endPoint.z)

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
          <circle ref={markerRef} cx={start.x} cy={start.y} r="5" fill="#dc3545" stroke="#fff" strokeWidth="2" />
        </svg>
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
