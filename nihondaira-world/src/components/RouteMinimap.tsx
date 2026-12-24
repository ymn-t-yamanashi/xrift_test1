import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import { useTeleport, useUsers } from '@xrift/world-components'
import type { RefObject } from 'react'
import { Vector3 } from 'three'
import type { Group } from 'three'
import { COURSE_END_DISTANCE_METERS, COURSE_START_DISTANCE_METERS, HISTORIC_TOLL_SITES, ROAD_CENTERLINE_POINTS, SPAWN_DISTANCE_METERS, TUNNEL } from '../route'
import { getRouteMapPosition, ROUTE_MAP_VIEW_HEIGHT, ROUTE_MAP_VIEW_WIDTH } from '../routeMap'
import { createSpatialMovementTracker, getEstimatedRoadElevationMeters, getRouteProgress, getViewHeightFromRouteStart } from '../routeProgress'
import { getRoadRenderPointAtDistance, getRoadRenderSlice, ROAD_RENDER_POINTS } from '../roadGeometry'
import { dismissCourseArrival, getCourseArrivalState, INITIAL_COURSE_ARRIVAL } from '../courseArrival'
import { COURSE_BUS_STOPS } from '../busStopData'

interface RouteMinimapProps {
  worldRootRef: RefObject<Group | null>
  showHistoricBridge: boolean
  onToggleHistoricBridge: () => void
}

export const RouteMinimap = ({ worldRootRef, showHistoricBridge, onToggleHistoricBridge }: RouteMinimapProps) => {
  const camera = useThree((state) => state.camera)
  const overlayAnchorRef = useRef<Group>(null)
  const markerRef = useRef<SVGCircleElement>(null)
  const kilometerPostRef = useRef<HTMLSpanElement>(null)
  const distanceRef = useRef<HTMLSpanElement>(null)
  const roadHeightRef = useRef<HTMLElement>(null)
  const roadElevationRef = useRef<HTMLElement>(null)
  const viewHeightRef = useRef<HTMLElement>(null)
  const movementSpeedRef = useRef<HTMLSpanElement>(null)
  const cameraWorldPosition = useRef<Vector3 | null>(null)
  const cameraWorldDirection = useRef<Vector3 | null>(null)
  const cameraLocalPosition = useRef<Vector3 | null>(null)
  const movementLocalPosition = useRef<Vector3 | null>(null)
  const displayElapsed = useRef(0)
  const movementTracker = useMemo(createSpatialMovementTracker, [])
  const distanceFormat = useMemo(() => new Intl.NumberFormat('ja-JP'), [])
  const [confirmReturnToStart, setConfirmReturnToStart] = useState(false)
  const arrivalRef = useRef(INITIAL_COURSE_ARRIVAL)
  const [showArrival, setShowArrival] = useState(false)
  const { teleport } = useTeleport()
  const { getLocalMovement } = useUsers()
  const spawnPoint = useMemo(() => getRoadRenderPointAtDistance(SPAWN_DISTANCE_METERS), [])
  const routePolyline = useMemo(
    () => ROAD_CENTERLINE_POINTS.map((point) => {
      const mapPoint = getRouteMapPosition(point.x, point.z)
      return `${mapPoint.x.toFixed(2)},${mapPoint.y.toFixed(2)}`
    }).join(' '),
    [],
  )
  const coursePolyline = useMemo(
    () => getRoadRenderSlice(COURSE_START_DISTANCE_METERS, COURSE_END_DISTANCE_METERS)
      // 地図表示は約2m間隔に間引き、始終点を残す。
      .filter((_point, index, points) => index % 20 === 0 || index === points.length - 1)
      .map((point) => {
        const mapPoint = getRouteMapPosition(point.x, point.z)
        return `${mapPoint.x.toFixed(2)},${mapPoint.y.toFixed(2)}`
      }).join(' '),
    [],
  )
  const courseStartWorld = useMemo(() => getRoadRenderPointAtDistance(COURSE_START_DISTANCE_METERS), [])
  const courseEndWorld = useMemo(() => getRoadRenderPointAtDistance(COURSE_END_DISTANCE_METERS), [])
  const start = getRouteMapPosition(courseStartWorld.x, courseStartWorld.z)
  const end = getRouteMapPosition(courseEndWorld.x, courseEndWorld.z)
  const tunnelStartWorld = getRoadRenderPointAtDistance(TUNNEL.fromMeters)
  const tunnelEndWorld = getRoadRenderPointAtDistance(TUNNEL.toMeters)
  const tunnelStart = getRouteMapPosition(tunnelStartWorld.x, tunnelStartWorld.z)
  const tunnelEnd = getRouteMapPosition(tunnelEndWorld.x, tunnelEndWorld.z)

  const returnToStart = () => {
    if (!confirmReturnToStart) {
      setConfirmReturnToStart(true)
      return
    }

    const worldRoot = worldRootRef.current
    if (!worldRoot) return

    worldRoot.updateWorldMatrix(true, false)
    const destination = worldRoot.localToWorld(new Vector3(
      spawnPoint.x,
      spawnPoint.y + 0.9,
      spawnPoint.z,
    ))
    teleport({
      position: [destination.x, destination.y, destination.z],
      yaw: spawnPoint.heading * 180 / Math.PI + 180,
    })
    arrivalRef.current = dismissCourseArrival(arrivalRef.current)
    movementTracker.reset()
    setShowArrival(false)
    setConfirmReturnToStart(false)
  }

  useFrame((_state, delta) => {
    const worldRoot = worldRootRef.current
    const marker = markerRef.current
    cameraWorldPosition.current ??= camera.position.clone()
    camera.getWorldPosition(cameraWorldPosition.current)
    cameraWorldDirection.current ??= new Vector3()
    camera.getWorldDirection(cameraWorldDirection.current)
    const overlayAnchor = overlayAnchorRef.current
    if (overlayAnchor) {
      overlayAnchor.position
        .copy(cameraWorldPosition.current)
        .addScaledVector(cameraWorldDirection.current, 1)
    }

    if (!worldRoot || !marker) return

    // 表示値は20Hzで更新し、毎フレームの経路探索とDOM更新を省く。
    displayElapsed.current += delta
    if (displayElapsed.current < 0.05) return
    const displayDelta = displayElapsed.current
    displayElapsed.current = 0
    worldRoot.updateWorldMatrix(true, false)
    cameraLocalPosition.current ??= new Vector3()
    const playerPosition = worldRoot.worldToLocal(cameraLocalPosition.current.copy(cameraWorldPosition.current))
    const arrival = getCourseArrivalState(arrivalRef.current, playerPosition, courseEndWorld)
    if (arrival !== arrivalRef.current) {
      arrivalRef.current = arrival
      setShowArrival(arrival.visible)
    }
    // 速度はSDKの足元位置から求め、頭の動きによる変動を抑える。
    const movement = getLocalMovement()
    const feet = movement.position
    movementLocalPosition.current ??= new Vector3()
    const movementPosition = worldRoot.worldToLocal(movementLocalPosition.current.set(feet.x, feet.y, feet.z))
    const movementSpeed = movementTracker.update(movementPosition, displayDelta, movement.isGrounded)
    const movementSpeedLabel = `${movementSpeed.toFixed(1)} m/s`
    if (movementSpeedRef.current && movementSpeedRef.current.textContent !== movementSpeedLabel) {
      movementSpeedRef.current.textContent = movementSpeedLabel
    }

    const mapPoint = getRouteMapPosition(playerPosition.x, playerPosition.z)
    marker.setAttribute('cx', mapPoint.x.toFixed(2))
    marker.setAttribute('cy', mapPoint.y.toFixed(2))

    const routeProgress = getRouteProgress(playerPosition.x, playerPosition.z)
    const kilometerPost = `${(routeProgress.kilometerPostMeters / 1000).toFixed(1)}km`
    const kilometerPostLabel = kilometerPostRef.current
    if (kilometerPostLabel && kilometerPostLabel.textContent !== kilometerPost) kilometerPostLabel.textContent = kilometerPost
    const distanceLabel = distanceRef.current
    const modelDistance = `${distanceFormat.format(Math.round(routeProgress.horizontalDistanceMeters))}m`
    if (distanceLabel && distanceLabel.textContent !== modelDistance) distanceLabel.textContent = modelDistance
    const height = routeProgress.roadHeightFromStartMeters
    const heightText = `${height > 0 ? '+' : ''}${height.toFixed(1)}m`
    if (roadHeightRef.current && roadHeightRef.current.textContent !== heightText) roadHeightRef.current.textContent = heightText
    const elevationText = `${getEstimatedRoadElevationMeters(height).toFixed(1)}m`
    if (roadElevationRef.current && roadElevationRef.current.textContent !== elevationText) roadElevationRef.current.textContent = elevationText
    const viewHeight = getViewHeightFromRouteStart(playerPosition.y, ROAD_RENDER_POINTS[0].y)
    const viewHeightText = `${viewHeight > 0 ? '+' : ''}${viewHeight.toFixed(1)}m`
    if (viewHeightRef.current && viewHeightRef.current.textContent !== viewHeightText) viewHeightRef.current.textContent = viewHeightText
  })

  return (
    <group ref={overlayAnchorRef}>
      <Html
        fullscreen
        pointerEvents="none"
        style={{ pointerEvents: 'none' }}
        calculatePosition={(_element, _camera, size) => [size.width / 2, size.height / 2]}
        zIndexRange={[2147483647, 2147483647]}
      >
      <aside
        aria-label="日本平パークウェイのミニマップ"
        style={{
          position: 'absolute',
          top: 'max(64px, calc(env(safe-area-inset-top) + 52px))',
          right: 'max(12px, env(safe-area-inset-right))',
          width: 'min(42vw, 176px)',
          maxHeight: 'calc(100dvh - max(64px, calc(env(safe-area-inset-top) + 52px)) - max(12px, env(safe-area-inset-bottom)))',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          boxSizing: 'border-box',
          padding: '10px',
          border: '1px solid rgba(26, 46, 68, 0.18)',
          borderRadius: '12px',
          background: 'rgba(250, 252, 255, 0.94)',
          boxShadow: '0 4px 18px rgba(17, 31, 48, 0.2)',
          color: '#24364a',
          fontFamily: 'system-ui, sans-serif',
          pointerEvents: 'auto',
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
          viewBox={`0 0 ${ROUTE_MAP_VIEW_WIDTH} ${ROUTE_MAP_VIEW_HEIGHT}`}
          style={{ display: 'block', width: '100%', height: 'auto', overflow: 'visible' }}
        >
          <rect x="0" y="0" width={ROUTE_MAP_VIEW_WIDTH} height={ROUTE_MAP_VIEW_HEIGHT} rx="8" fill="#eaf0f4" />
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
          <polyline
            points={coursePolyline}
            fill="none"
            stroke="#d9782f"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx={start.x} cy={start.y} r="3.5" fill="#267a55" stroke="#fff" strokeWidth="1.5" />
          <circle cx={end.x} cy={end.y} r="3.5" fill="#326ca8" stroke="#fff" strokeWidth="1.5" />
          <line x1={tunnelStart.x} y1={tunnelStart.y} x2={tunnelEnd.x} y2={tunnelEnd.y} stroke="#c17b28" strokeWidth="5" strokeLinecap="round" />
          {COURSE_BUS_STOPS.map((stop) => {
            const marker = getRouteMapPosition(stop.x, stop.z)
            return (
              <rect key={stop.id} x={marker.x - 3.5} y={marker.y - 3.5} width="7" height="7"
                fill="#087f8c" stroke="#fff" strokeWidth="1.5" transform={`rotate(45 ${marker.x} ${marker.y})`}>
                <title>{stop.name}（バス停留所の参考位置）</title>
              </rect>
            )
          })}
          {HISTORIC_TOLL_SITES.map((site) => {
            const marker = getRouteMapPosition(site.x, site.z)
            return (
              <circle key={`toll-site-${site.id}`} cx={marker.x} cy={marker.y} r="3.5" fill="#d47b23" stroke="#fff" strokeWidth="1.5">
                <title>{site.name}の旧料金所跡{site.status === 'approximate' ? '（位置推定）' : ''}</title>
              </circle>
            )
          })}
          <circle ref={markerRef} cx={start.x} cy={start.y} r="5" fill="#dc3545" stroke="#fff" strokeWidth="2" />
        </svg>
        <div
          aria-label="現在位置、キロポスト、移動速度"
          style={{
            display: 'grid',
            gap: '4px',
            padding: '7px 2px 2px',
            fontSize: '11px',
            lineHeight: 1.3,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
            <span>Kポスト</span>
            <strong ref={kilometerPostRef} style={{ textAlign: 'right' }}>0.0km</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
            <span>モデル距離</span>
            <strong><span ref={distanceRef}>0m</span></strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }} title="最寄りの道路中心高と全線起点の差。飛行高度は含みません。">
            <span>道路高（起点比）</span>
            <strong ref={roadHeightRef}>0.0m</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
            <span>道路標高（推定）</span>
            <strong ref={roadElevationRef}>73.1m</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
            <span>視点高（起点比）</span>
            <strong ref={viewHeightRef}>0.0m</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
            <span>移動速度（3D）</span>
            <strong><span ref={movementSpeedRef} data-movement-speed>0.0 m/s</span></strong>
          </div>
          <small style={{ color: '#526577', fontSize: '9px' }}>起点比はモデル道路の起点基準です。道路標高は静岡県公開地表を基準にした推定値です。</small>
          <small style={{ color: '#526577', fontSize: '9px' }}>実際のKポスト番号・設置位置は未確認です。Kポストはモデル起点基準の100m単位の暫定表示です。橙線は指定開始地点〜山頂駐車場入口の暫定位置です。</small>
          {COURSE_BUS_STOPS.map((stop) => (
            <small key={stop.id} style={{ color: '#08717c', fontSize: '10px' }}>◆ {stop.name}（バス停参考位置）</small>
          ))}
        </div>
        {showArrival && (
          <div
            role="status"
            style={{
              marginTop: '7px', padding: '8px', borderRadius: '6px',
              background: '#e5f3eb', color: '#20583a', fontSize: '11px', lineHeight: 1.4,
            }}
          >
            <strong>山頂駐車場入口の付近です</strong>
            <div>周辺の探索を続けることもできます。</div>
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation()
                arrivalRef.current = dismissCourseArrival(arrivalRef.current)
                setShowArrival(false)
              }}
              style={{
                marginTop: '5px', border: '1px solid #397451', borderRadius: '5px',
                padding: '4px 7px', background: '#fff', color: '#20583a', fontSize: '10px', pointerEvents: 'auto',
              }}
            >
              閉じる
            </button>
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', paddingTop: '7px', pointerEvents: 'auto' }}>
          {!confirmReturnToStart ? (
            <button
              type="button"
              onClick={returnToStart}
              style={{ border: 0, borderRadius: '5px', padding: '6px 8px', background: '#34495e', color: '#fff', fontSize: '10px' }}
            >
              起点へ戻る
            </button>
          ) : (
            <>
              <span style={{ flexBasis: '100%', fontSize: '9px' }}>現在位置から移動します</span>
              <button
                type="button"
                onClick={returnToStart}
                style={{ border: 0, borderRadius: '5px', padding: '6px 8px', background: '#34495e', color: '#fff', fontSize: '10px' }}
              >
                起点へ移動
              </button>
              <button
                type="button"
                onClick={() => setConfirmReturnToStart(false)}
                style={{ border: '1px solid #526577', borderRadius: '5px', padding: '6px 8px', background: '#fff', color: '#24364a', fontSize: '10px' }}
              >
                キャンセル
              </button>
            </>
          )}
          <button
            type="button"
            aria-pressed={showHistoricBridge}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => { event.stopPropagation(); onToggleHistoricBridge() }}
            style={{ border: '1px solid #526577', borderRadius: '5px', padding: '6px 8px', background: showHistoricBridge ? '#34495e' : '#fff', color: showHistoricBridge ? '#fff' : '#24364a', fontSize: '10px' }}
          >
            旧歩道橋を表示（2018年）
          </button>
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
          <span>
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}
            >
              © OpenStreetMap contributors
            </a>
            {' · '}
            <a
              href="https://opendatacommons.org/licenses/odbl/1-0/"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}
            >
              ODbL 1.0
            </a>
          </span>
          <span>
            地表・縦断・伊豆遠景
            {' · '}
            <a href="https://www.pref.shizuoka.jp/machizukuri/1049255/1052183.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>静岡県 VIRTUAL SHIZUOKA</a>
            {' / '}
            <a href="https://gbank.gsj.jp/seamless/elev/" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>産総研</a>
            {' / '}
            <a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>CC BY 4.0</a>
            （加工）
          </span>
          <span>
            路面・駐車区画・樹冠位置と高さの参考 · <a href="https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>静岡県オルソ画像・点群</a>
            {' · '}<a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>CC BY 4.0</a>（加工）
          </span>
          <span>
            富士山標高 · <a href="https://tiles.gsj.jp/tiles/elev2/index.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>静岡県・山梨県／林野庁・産総研</a>
            {' · '}<a href="https://creativecommons.org/licenses/by/" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>CC BY</a>（静岡県は4.0、加工）
          </span>
          <span>
            伊豆遠景 · <a href="https://tiles.gsj.jp/tiles/elev2/index.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>静岡県・神奈川県／産総研（CC BY、加工）</a>
            {' · '}<a href="https://nlftp.mlit.go.jp/ksj/other/agreement.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>国土交通省 国土数値情報（加工）</a>
          </span>
          <span>
            <a href="https://www.mlit.go.jp/road/census/r3/" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>国土交通省 全国道路・街路交通情勢調査（2021年）</a>
            （代表幅員・速度を加工）
          </span>
          <span>
            <a href="https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P11-v3_0.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>国土交通省 国土数値情報 バス停留所（2022年）</a>（位置を加工）
          </span>
          <span>
            <a href="https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-L03-b-2021.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>国土交通省 国土数値情報 土地利用細分メッシュ（2021年）</a>
            {' · '}
            <a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>CC BY 4.0</a>
            （加工）
          </span>
          <span>
            <a href="https://www.maff.go.jp/j/tokei/porigon/" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>農林水産省 筆ポリゴンデータ（2026年度公開）</a>
            （農地形状を加工）
          </span>
          <span>
            海岸線 · <a href="https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2025.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>国土交通省 国土数値情報 行政区域（2025年）</a>
            {' · '}<a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>CC BY 4.0</a>（加工）
          </span>
          <span>
            <a href="https://www.arcgis.com/home/item.html?id=0d209199d8a2446cb88b805cc21844dc" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>環境省 生物多様性センター 現存植生図2024</a>
            {' · '}
            <a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>CC BY 4.0</a>
            （加工）
          </span>
          <span>
            <a href="https://opendata.pref.shizuoka.jp/dataset/12826.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>静岡県 森林計画図</a>
            {' · '}
            <a href="https://opendata.pref.shizuoka.jp/dataset/12830.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>森林簿</a>
            （CC BY、アカマツ区画を加工）
          </span>
          <span>
            建物 · <a href="https://www.geospatial.jp/ckan/dataset/plateau-22100-shizuoka-shi-2023" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>静岡市 Project PLATEAU（2023年度）</a>（建物外形・高さ、道路区域を加工）
          </span>
          <span>
            茶畑の色の参考 · <a href="https://opendata.pref.shizuoka.jp/dataset/12423.html" target="_blank" rel="noopener noreferrer"
              style={{ color: 'inherit', pointerEvents: 'auto' }}>静岡市広報課 写真データ（日本平）</a>（CC BY）
          </span>
          <span>道路高・縦断勾配は推定値</span>
        </footer>
      </aside>
      </Html>
    </group>
  )
}
