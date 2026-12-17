import { RigidBody } from '@react-three/rapier'
import { SpawnPoint, useWorldAudio } from '@xrift/world-components'
import { useEffect, useMemo } from 'react'
import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, SRGBColorSpace } from 'three'
import type { Texture } from 'three'
import { Skybox } from './components/Skybox'
import { COLORS, WORLD_CONFIG } from './constants'
import { ROAD_CENTERLINE_POINTS, ROUTE_LENGTH_METERS, ROUTE_POINTS, type RoadPoint, type RoutePoint, type RouteWorldPoint } from './route'
import { createBarkTexture, createFoliageTexture, createRoadTexture } from './textures'

export interface WorldProps {
  position?: [number, number, number]
  scale?: number
}

interface SegmentDecoration {
  angle: number
  length: number
  midpoint: RouteWorldPoint
}

const getNormal = (points: readonly RouteWorldPoint[], index: number) => {
  const previous = points[Math.max(0, index - 1)]
  const next = points[Math.min(points.length - 1, index + 1)]
  const dx = next.x - previous.x
  const dz = next.z - previous.z
  const length = Math.hypot(dx, dz) || 1
  return { x: -dz / length, z: dx / length }
}

const getSegments = (points: readonly RouteWorldPoint[]): SegmentDecoration[] =>
  points.slice(0, -1).map((point, index) => {
    const next = points[index + 1]
    const dx = next.x - point.x
    const dz = next.z - point.z
    return {
      angle: Math.atan2(dx, dz),
      length: Math.hypot(dx, dz),
      midpoint: {
        x: (point.x + next.x) / 2,
        y: (point.y + next.y) / 2,
        z: (point.z + next.z) / 2,
      },
    }
  })

const createRoadGeometry = (points: readonly RoadPoint[], width: number) => {
  const vertices: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  points.forEach((point, index) => {
    const normal = getNormal(points, index)
    vertices.push(
      point.x + normal.x * width / 2,
      point.y + 0.02,
      point.z + normal.z * width / 2,
      point.x - normal.x * width / 2,
      point.y + 0.02,
      point.z - normal.z * width / 2,
    )
    const textureV = point.distanceMeters / 12
    uvs.push(0, textureV, 1, textureV)
  })

  for (let index = 0; index < points.length - 1; index += 1) {
    const current = index * 2
    const next = current + 2
    indices.push(current, next, current + 1, current + 1, next, next + 1)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const getTerrainHeight = (x: number, z: number, points: readonly RouteWorldPoint[]) => {
  let nearestDistance = Number.POSITIVE_INFINITY
  let nearestHeight = points[0].y

  points.forEach((point) => {
    const distance = Math.hypot(x - point.x, z - point.z)
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearestHeight = point.y
    }
  })

  const falloff = Math.min(nearestDistance * 0.025, 14)
  const rolling = Math.sin(x * 0.012) * 0.35 + Math.cos(z * 0.016) * 0.3
  return nearestHeight - 0.8 - falloff + rolling
}

const createTerrainGeometry = (
  width: number,
  depth: number,
  centerX: number,
  centerZ: number,
  points: readonly RouteWorldPoint[],
) => {
  const cellsX = 48
  const cellsZ = 32
  const vertices: number[] = []
  const indices: number[] = []
  const halfWidth = width / 2
  const halfDepth = depth / 2

  for (let zIndex = 0; zIndex <= cellsZ; zIndex += 1) {
    for (let xIndex = 0; xIndex <= cellsX; xIndex += 1) {
      const x = (xIndex / cellsX) * width - halfWidth + centerX
      const z = (zIndex / cellsZ) * depth - halfDepth + centerZ
      const y = getTerrainHeight(x, z, points)
      vertices.push(x, y, z)
    }
  }

  for (let zIndex = 0; zIndex < cellsZ; zIndex += 1) {
    for (let xIndex = 0; xIndex < cellsX; xIndex += 1) {
      const current = zIndex * (cellsX + 1) + xIndex
      const nextRow = current + cellsX + 1
      indices.push(current, nextRow, current + 1, current + 1, nextRow, nextRow + 1)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const Tree = ({
  position,
  scale = 1,
  barkTexture,
  foliageTexture,
}: {
  position: [number, number, number]
  scale?: number
  barkTexture: Texture
  foliageTexture: Texture
}) => (
  <group position={position} scale={scale}>
    <mesh position={[0, 0.8, 0]} castShadow>
      <cylinderGeometry args={[0.12, 0.18, 1.6, 6]} />
      <meshStandardMaterial map={barkTexture} color="#ffffff" roughness={1} />
    </mesh>
    <mesh position={[0, 1.9, 0]} castShadow>
      <coneGeometry args={[1.05, 2.5, 7]} />
      <meshStandardMaterial map={foliageTexture} color="#ffffff" roughness={1} />
    </mesh>
  </group>
)

const Shrub = ({
  position,
  scale,
  foliageTexture,
}: {
  position: [number, number, number]
  scale: [number, number, number]
  foliageTexture: Texture
}) => (
  <mesh position={position} scale={scale} castShadow>
    <icosahedronGeometry args={[0.9, 1]} />
    <meshStandardMaterial map={foliageTexture} color="#ffffff" roughness={1} flatShading />
  </mesh>
)

const RoadMarkings = ({ segments }: { segments: readonly SegmentDecoration[] }) => (
  <group>
    {segments.map((segment, index) => (
      <group key={`marking-${index}`}>
        <mesh
          position={[segment.midpoint.x, segment.midpoint.y + 0.07, segment.midpoint.z]}
          rotation={[0, segment.angle, 0]}
          receiveShadow
        >
          <boxGeometry args={[0.16, 0.025, segment.length * 0.48]} />
          <meshStandardMaterial color={COLORS.roadCenterLine} roughness={0.8} />
        </mesh>
        <mesh
          position={[
            segment.midpoint.x - Math.sin(segment.angle) * (WORLD_CONFIG.roadWidth / 2 - 0.18),
            segment.midpoint.y + 0.06,
            segment.midpoint.z - Math.cos(segment.angle) * (WORLD_CONFIG.roadWidth / 2 - 0.18),
          ]}
          rotation={[0, segment.angle, 0]}
        >
          <boxGeometry args={[0.08, 0.02, segment.length]} />
          <meshStandardMaterial color={COLORS.roadLine} roughness={0.8} />
        </mesh>
        <mesh
          position={[
            segment.midpoint.x + Math.sin(segment.angle) * (WORLD_CONFIG.roadWidth / 2 - 0.18),
            segment.midpoint.y + 0.06,
            segment.midpoint.z + Math.cos(segment.angle) * (WORLD_CONFIG.roadWidth / 2 - 0.18),
          ]}
          rotation={[0, segment.angle, 0]}
        >
          <boxGeometry args={[0.08, 0.02, segment.length]} />
          <meshStandardMaterial color={COLORS.roadLine} roughness={0.8} />
        </mesh>
      </group>
    ))}
  </group>
)

const Guardrails = ({ points }: { points: readonly RouteWorldPoint[] }) => {
  const segments = useMemo(() => getSegments(points), [points])
  const posts = points.filter((_, index) => index % 2 === 1)

  return (
    <group>
      {posts.map((point, index) => {
        const sourceIndex = index * 2 + 1
        const normal = getNormal(points, sourceIndex)
        const x = point.x + normal.x * (WORLD_CONFIG.roadWidth / 2 + 0.35)
        const z = point.z + normal.z * (WORLD_CONFIG.roadWidth / 2 + 0.35)
        return (
          <mesh key={`post-${index}`} position={[x, point.y + 0.55, z]} castShadow>
            <boxGeometry args={[0.12, 1.1, 0.12]} />
            <meshStandardMaterial color={COLORS.guardrailShadow} roughness={0.85} />
          </mesh>
        )
      })}
      {segments.map((segment, index) => {
        const normal = getNormal(points, index)
        const offset = WORLD_CONFIG.roadWidth / 2 + 0.35
        return (
          <mesh
            key={`rail-${index}`}
            position={[
              segment.midpoint.x + normal.x * offset,
              segment.midpoint.y + 1.02,
              segment.midpoint.z + normal.z * offset,
            ]}
            rotation={[0, segment.angle, 0]}
            castShadow
          >
            <boxGeometry args={[0.12, 0.16, segment.length + 0.2]} />
            <meshStandardMaterial color={COLORS.guardrail} metalness={0.45} roughness={0.65} />
          </mesh>
        )
      })}
    </group>
  )
}

const RoadsideMarkers = ({ points }: { points: readonly RouteWorldPoint[] }) => (
  <group>
    {points.map((point, index) => {
      if (index === 0 || index % 2 === 0) return null
      const normal = getNormal(points, index)
      const side = index % 4 === 1 ? 1 : -1
      const offset = WORLD_CONFIG.roadWidth / 2 + 0.72
      const x = point.x + normal.x * offset * side
      const z = point.z + normal.z * offset * side

      return (
        <group key={`roadside-marker-${index}`} position={[x, point.y, z]}>
          <mesh position={[0, 0.38, 0]} castShadow>
            <boxGeometry args={[0.12, 0.76, 0.12]} />
            <meshStandardMaterial color={COLORS.roadsideMarker} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.66, 0]} castShadow>
            <boxGeometry args={[0.16, 0.14, 0.08]} />
            <meshStandardMaterial color={COLORS.roadsideReflector} roughness={0.7} />
          </mesh>
        </group>
      )
    })}
  </group>
)

const CurveWarningSigns = ({ points }: { points: readonly RoadPoint[] }) => {
  const signs = useMemo(
    () => points
      .filter((point) => point.distanceMeters > 0 && point.distanceMeters < ROUTE_LENGTH_METERS)
      .filter((point) => point.distanceMeters % 400 === 0)
      .map((point) => {
        const sourceIndex = points.indexOf(point)
        const previous = points[Math.max(0, sourceIndex - 2)]
        const next = points[Math.min(points.length - 1, sourceIndex + 2)]
        const beforeAngle = Math.atan2(point.x - previous.x, point.z - previous.z)
        const afterAngle = Math.atan2(next.x - point.x, next.z - point.z)
        const turn = Math.atan2(Math.sin(afterAngle - beforeAngle), Math.cos(afterAngle - beforeAngle))
        const normal = getNormal(points, sourceIndex)
        const side = turn >= 0 ? -1 : 1
        const offset = WORLD_CONFIG.roadWidth / 2 + 1.25
        return {
          point,
          rotation: Math.atan2(next.x - previous.x, next.z - previous.z),
          position: [point.x + normal.x * offset * side, point.y, point.z + normal.z * offset * side] as [number, number, number],
          side,
        }
      }),
    [points],
  )

  return (
    <group>
      {signs.map((sign) => (
        <group key={`curve-warning-${sign.point.distanceMeters}`} position={sign.position} rotation={[0, sign.rotation, 0]}>
          <mesh position={[0, 0.72, 0]} castShadow>
            <cylinderGeometry args={[0.035, 0.035, 1.44, 6]} />
            <meshStandardMaterial color={COLORS.guardrailShadow} roughness={0.85} />
          </mesh>
          <mesh position={[0, 1.42, 0]} castShadow>
            <boxGeometry args={[1.25, 0.72, 0.08]} />
            <meshStandardMaterial color={COLORS.roadLine} roughness={0.8} />
          </mesh>
          <mesh position={[sign.side * 0.18, 1.42, -0.052]} rotation={[0, 0, sign.side * Math.PI / 4]}>
            <boxGeometry args={[0.09, 0.48, 0.025]} />
            <meshStandardMaterial color={COLORS.marker} roughness={0.75} />
          </mesh>
          <mesh position={[-sign.side * 0.18, 1.42, -0.052]} rotation={[0, 0, -sign.side * Math.PI / 4]}>
            <boxGeometry args={[0.09, 0.48, 0.025]} />
            <meshStandardMaterial color={COLORS.marker} roughness={0.75} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

const UtilityWire = ({
  from,
  to,
}: {
  from: [number, number, number]
  to: [number, number, number]
}) => {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  const horizontalLength = Math.hypot(dx, dz) || 1
  const length = Math.hypot(horizontalLength, dy)
  const yaw = Math.atan2(dx, dz)
  const pitch = Math.atan2(horizontalLength, dy)

  return (
    <mesh
      position={[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]}
      rotation={[pitch, yaw, 0]}
    >
      <cylinderGeometry args={[0.025, 0.025, length, 5]} />
      <meshStandardMaterial color="#303735" roughness={0.75} metalness={0.15} />
    </mesh>
  )
}

const UtilityPoles = ({ points }: { points: readonly RoadPoint[] }) => {
  const poles = useMemo(
    () => points
      .filter((point) => point.distanceMeters >= 100 && point.distanceMeters <= 2100 && point.distanceMeters % 400 === 100)
      .map((point) => {
        const sourceIndex = points.indexOf(point)
        const normal = getNormal(points, sourceIndex)
        const next = points[Math.min(points.length - 1, sourceIndex + 1)]
        const previous = points[Math.max(0, sourceIndex - 1)]
        const heading = Math.atan2(next.x - previous.x, next.z - previous.z)
        const side = 1
        const offset = WORLD_CONFIG.roadWidth / 2 + 3.2
        const base: [number, number, number] = [
          point.x + normal.x * offset * side,
          point.y - 0.35,
          point.z + normal.z * offset * side,
        ]
        const crossarmHalfWidth = 0.7
        const leftTop: [number, number, number] = [
          base[0] + normal.x * crossarmHalfWidth,
          base[1] + 8.2,
          base[2] + normal.z * crossarmHalfWidth,
        ]
        const rightTop: [number, number, number] = [
          base[0] - normal.x * crossarmHalfWidth,
          base[1] + 8.2,
          base[2] - normal.z * crossarmHalfWidth,
        ]
        return { point, base, leftTop, rightTop, heading }
      }),
    [points],
  )

  return (
    <group>
      {poles.map((pole, index) => (
        <group key={`utility-pole-${pole.point.distanceMeters}`}>
          <mesh position={[pole.base[0], pole.base[1] + 4.1, pole.base[2]]} castShadow>
            <cylinderGeometry args={[0.1, 0.14, 8.2, 7]} />
            <meshStandardMaterial color="#5b5148" roughness={0.9} />
          </mesh>
          <mesh
            position={[pole.base[0], pole.base[1] + 7.7, pole.base[2]]}
            rotation={[0, pole.heading, 0]}
            castShadow
          >
            <boxGeometry args={[1.65, 0.12, 0.12]} />
            <meshStandardMaterial color="#5b5148" roughness={0.9} />
          </mesh>
          {index > 0 && (
            <>
              <UtilityWire from={poles[index - 1].leftTop} to={pole.leftTop} />
              <UtilityWire from={poles[index - 1].rightTop} to={pole.rightTop} />
            </>
          )}
        </group>
      ))}
    </group>
  )
}

const Road = ({ points }: { points: readonly RoadPoint[] }) => {
  const roadGeometry = useMemo(
    () => createRoadGeometry(points, WORLD_CONFIG.roadWidth),
    [points],
  )
  const segments = useMemo(() => getSegments(points), [points])
  const roadTexture = useMemo(createRoadTexture, [])

  useEffect(() => () => roadTexture.dispose(), [roadTexture])

  return (
    <>
      <RigidBody type="fixed" colliders="trimesh" friction={1} restitution={0}>
        <mesh geometry={roadGeometry} receiveShadow castShadow>
          <meshStandardMaterial map={roadTexture} color="#ffffff" roughness={0.95} metalness={0.05} />
        </mesh>
      </RigidBody>
      <RoadMarkings segments={segments} />
      <Guardrails points={points} />
      <RoadsideMarkers points={points} />
    </>
  )
}

const StartGate = ({ point, nextPoint }: { point: RoutePoint; nextPoint: RoutePoint }) => (
  <group
    position={[point.x, point.y, point.z]}
    rotation={[0, Math.atan2(nextPoint.x - point.x, nextPoint.z - point.z), 0]}
  >
    <mesh position={[-3.0, 1.45, 0]} castShadow>
      <boxGeometry args={[0.35, 2.9, 0.35]} />
      <meshStandardMaterial color={COLORS.marker} roughness={0.8} />
    </mesh>
    <mesh position={[3.0, 1.45, 0]} castShadow>
      <boxGeometry args={[0.35, 2.9, 0.35]} />
      <meshStandardMaterial color={COLORS.marker} roughness={0.8} />
    </mesh>
    <mesh position={[0, 2.8, 0]} castShadow>
      <boxGeometry args={[6.3, 0.35, 0.35]} />
      <meshStandardMaterial color={COLORS.marker} roughness={0.8} />
    </mesh>
    <mesh position={[0, 2.35, 0]}>
      <boxGeometry args={[5.6, 0.08, 0.42]} />
      <meshStandardMaterial color={COLORS.roadLine} roughness={0.8} />
    </mesh>
  </group>
)

const ViewpointDeck = ({ point, previousPoint }: { point: RoutePoint; previousPoint: RoutePoint }) => (
  <group
    position={[point.x, point.y, point.z]}
    rotation={[0, Math.atan2(point.x - previousPoint.x, point.z - previousPoint.z), 0]}
  >
    <mesh position={[0, 0.18, 2.8]} receiveShadow castShadow>
      <boxGeometry args={[8.5, 0.35, 5.5]} />
      <meshStandardMaterial color={COLORS.deck} roughness={1} />
    </mesh>
    <mesh position={[-3.8, 1.0, 4.9]} castShadow>
      <boxGeometry args={[0.16, 1.6, 0.16]} />
      <meshStandardMaterial color={COLORS.deckRail} metalness={0.2} roughness={0.7} />
    </mesh>
    <mesh position={[3.8, 1.0, 4.9]} castShadow>
      <boxGeometry args={[0.16, 1.6, 0.16]} />
      <meshStandardMaterial color={COLORS.deckRail} metalness={0.2} roughness={0.7} />
    </mesh>
    <mesh position={[0, 1.0, 4.9]} castShadow>
      <boxGeometry args={[7.8, 0.16, 0.16]} />
      <meshStandardMaterial color={COLORS.deckRail} metalness={0.2} roughness={0.7} />
    </mesh>
    <mesh position={[0, 0.9, 5.3]} castShadow>
      <boxGeometry args={[7.8, 0.16, 0.16]} />
      <meshStandardMaterial color={COLORS.deckRail} metalness={0.2} roughness={0.7} />
    </mesh>
  </group>
)

const makeSignTexture = (lines: readonly string[]) => {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) return null

  context.fillStyle = '#f4f0e7'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#bd4b3f'
  context.lineWidth = 12
  context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16)
  context.fillStyle = '#1f2c38'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = 'bold 62px sans-serif'
  context.fillText(lines[0], canvas.width / 2, 86)
  context.font = 'bold 42px sans-serif'
  context.fillText(lines[1], canvas.width / 2, 174)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const RouteSign = ({ point, nextPoint }: { point: RoutePoint; nextPoint: RoutePoint }) => {
  const texture = useMemo(
    () => makeSignTexture(['日本平パークウェイ', '静岡側・技術検証 / 速度競争なし']),
    [],
  )
  const dx = nextPoint.x - point.x
  const dz = nextPoint.z - point.z
  const length = Math.hypot(dx, dz) || 1
  const normal = { x: -dz / length, z: dx / length }

  return (
    <group
      position={[point.x + normal.x * 5.4, point.y, point.z + normal.z * 5.4]}
      rotation={[0, Math.atan2(dx, dz), 0]}
    >
      <mesh position={[-1.45, 0.85, 0]} castShadow>
        <boxGeometry args={[0.16, 1.7, 0.16]} />
        <meshStandardMaterial color={COLORS.guardrailShadow} roughness={0.8} />
      </mesh>
      <mesh position={[1.45, 0.85, 0]} castShadow>
        <boxGeometry args={[0.16, 1.7, 0.16]} />
        <meshStandardMaterial color={COLORS.guardrailShadow} roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.55, 0]} castShadow>
        <boxGeometry args={[3.2, 1.55, 0.12]} />
        <meshStandardMaterial color={COLORS.roadLine} roughness={0.8} />
      </mesh>
      {texture && (
        <mesh position={[0, 1.55, -0.071]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[3.0, 0.75]} />
          <meshBasicMaterial map={texture} side={DoubleSide} />
        </mesh>
      )}
    </group>
  )
}

const GuidanceBoard = ({ point, nextPoint }: { point: RoutePoint; nextPoint: RoutePoint }) => {
  const textures = useMemo(
    () => [
      makeSignTexture(['基本操作', '徒歩でゆっくり移動']),
      makeSignTexture(['安全案内', '酔ったら停止・休憩']),
      makeSignTexture(['ルート案内', '100mごとに表示']),
    ],
    [],
  )
  const dx = nextPoint.x - point.x
  const dz = nextPoint.z - point.z
  const length = Math.hypot(dx, dz) || 1
  const normal = { x: -dz / length, z: dx / length }

  return (
    <group
      position={[point.x - normal.x * 4.6, point.y, point.z - normal.z * 4.6]}
      rotation={[0, Math.atan2(dx, dz), 0]}
    >
      <mesh position={[0, 2.0, 0]} castShadow>
        <boxGeometry args={[9.4, 2.4, 0.14]} />
        <meshStandardMaterial color={COLORS.roadLine} roughness={0.85} />
      </mesh>
      {[-4.1, 4.1].map((x) => (
        <mesh key={`guidance-post-${x}`} position={[x, 1.0, 0]} castShadow>
          <boxGeometry args={[0.18, 2.0, 0.18]} />
          <meshStandardMaterial color={COLORS.guardrailShadow} roughness={0.8} />
        </mesh>
      ))}
      {textures.map((texture, index) =>
        texture ? (
          <mesh key={`guidance-panel-${index}`} position={[(index - 1) * 3.05, 2.0, -0.081]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[2.8, 1.3]} />
            <meshBasicMaterial map={texture} side={DoubleSide} />
          </mesh>
        ) : null,
      )}
    </group>
  )
}

const KilometerPost = ({ point, previousPoint, nextPoint, index }: {
  point: RoutePoint
  previousPoint: RoutePoint
  nextPoint: RoutePoint
  index: number
}) => {
  const texture = useMemo(
    () => makeSignTexture([`${(point.distanceMeters / 1000).toFixed(1)} km`, '起点から']),
    [point.distanceMeters],
  )
  const normal = getNormal([previousPoint, point, nextPoint], 1)
  const side = index % 2 === 0 ? 1 : -1
  const offset = WORLD_CONFIG.roadWidth / 2 + 0.6
  const rotation = Math.atan2(nextPoint.x - previousPoint.x, nextPoint.z - previousPoint.z)

  return (
    <group
      position={[point.x + normal.x * offset * side, point.y, point.z + normal.z * offset * side]}
      rotation={[0, rotation, 0]}
    >
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[0.1, 1.1, 0.1]} />
        <meshStandardMaterial color={COLORS.roadsideMarker} roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.18, 0]} castShadow>
        <boxGeometry args={[0.9, 0.46, 0.1]} />
        <meshStandardMaterial color={COLORS.roadsideMarker} roughness={0.85} />
      </mesh>
      {texture && (
        <mesh position={[0, 1.18, -0.056]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.76, 0.29]} />
          <meshBasicMaterial map={texture} side={DoubleSide} />
        </mesh>
      )}
    </group>
  )
}

const KilometerPosts = ({ points }: { points: readonly RoutePoint[] }) => (
  <group>
    {points.map((point, index) => (
      <KilometerPost
        key={`kilometer-post-${point.distanceMeters}`}
        point={point}
        previousPoint={points[Math.max(0, index - 1)]}
        nextPoint={points[Math.min(points.length - 1, index + 1)]}
        index={index}
      />
    ))}
  </group>
)

const FinishMarker = ({ point, previousPoint }: { point: RoutePoint; previousPoint: RoutePoint }) => {
  const texture = useMemo(
    () => makeSignTexture(['日本平山頂・展望地点', 'ここで一旦停止']),
    [],
  )
  const rotation = Math.atan2(point.x - previousPoint.x, point.z - previousPoint.z)

  return (
    <group position={[point.x, point.y, point.z]} rotation={[0, rotation, 0]}>
      <mesh position={[-3.0, 1.45, 0]} castShadow>
        <boxGeometry args={[0.35, 2.9, 0.35]} />
        <meshStandardMaterial color={COLORS.marker} roughness={0.8} />
      </mesh>
      <mesh position={[3.0, 1.45, 0]} castShadow>
        <boxGeometry args={[0.35, 2.9, 0.35]} />
        <meshStandardMaterial color={COLORS.marker} roughness={0.8} />
      </mesh>
      <mesh position={[0, 2.8, 0]} castShadow>
        <boxGeometry args={[6.3, 0.35, 0.35]} />
        <meshStandardMaterial color={COLORS.marker} roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.55, -0.08]} castShadow>
        <boxGeometry args={[5.4, 1.45, 0.12]} />
        <meshStandardMaterial color={COLORS.roadLine} roughness={0.8} />
      </mesh>
      {texture && (
        <mesh position={[0, 1.55, -0.151]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[5.1, 1.1]} />
          <meshBasicMaterial map={texture} side={DoubleSide} />
        </mesh>
      )}
    </group>
  )
}

const AmbientSound = () => {
  const { getContext, getDestination } = useWorldAudio()

  useEffect(() => {
    let active = true
    let windSource: AudioBufferSourceNode | null = null
    let windFilter: BiquadFilterNode | null = null
    let windGain: GainNode | null = null

    const start = () => {
      if (windSource) return

      const context = getContext()
      const createWind = () => {
        if (!active || windSource) return

        const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
        const samples = buffer.getChannelData(0)
        for (let index = 0; index < samples.length; index += 1) {
          samples[index] = (Math.random() * 2 - 1) * 0.28
        }

        windSource = context.createBufferSource()
        windSource.buffer = buffer
        windSource.loop = true
        windFilter = context.createBiquadFilter()
        windFilter.type = 'lowpass'
        windFilter.frequency.setValueAtTime(850, context.currentTime)
        windGain = context.createGain()
        windGain.gain.setValueAtTime(0.035, context.currentTime)
        windSource.connect(windFilter).connect(windGain).connect(getDestination())
        windSource.start()
      }

      if (context.state === 'suspended') {
        void context.resume().then(createWind).catch(() => undefined)
      } else {
        createWind()
      }
    }

    window.addEventListener('pointerdown', start, { passive: true })
    window.addEventListener('keydown', start)

    return () => {
      active = false
      window.removeEventListener('pointerdown', start)
      window.removeEventListener('keydown', start)
      windSource?.stop()
      windSource?.disconnect()
      windFilter?.disconnect()
      windGain?.disconnect()
    }
  }, [getContext, getDestination])

  return null
}

const Terrain = () => {
  const geometry = useMemo(
    () => createTerrainGeometry(
      WORLD_CONFIG.terrainWidth,
      WORLD_CONFIG.terrainDepth,
      WORLD_CONFIG.terrainCenterX,
      WORLD_CONFIG.terrainCenterZ,
      ROAD_CENTERLINE_POINTS,
    ),
    [],
  )

  return (
    <RigidBody type="fixed" colliders="trimesh" restitution={0} friction={1}>
      <mesh geometry={geometry} receiveShadow>
        <meshStandardMaterial color={COLORS.terrain} roughness={1} flatShading />
      </mesh>
    </RigidBody>
  )
}

const DistantLandscape = () => (
  <group>
    <mesh position={[500, -30, -750]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[2600, 1600]} />
      <meshStandardMaterial color={COLORS.sea} roughness={1} metalness={0.05} />
    </mesh>
    <mesh position={[100, 90, -1050]} scale={[1.8, 1.0, 1.0]}>
      <coneGeometry args={[170, 180, 8]} />
      <meshStandardMaterial color={COLORS.distantMountain} roughness={1} flatShading />
    </mesh>
    <mesh position={[600, 70, -1150]} scale={[2.8, 0.8, 1.0]}>
      <coneGeometry args={[250, 140, 9]} />
      <meshStandardMaterial color={COLORS.distantHaze} roughness={1} flatShading />
    </mesh>
    <mesh position={[1100, 100, -900]} scale={[1.6, 1.2, 1.0]}>
      <coneGeometry args={[180, 220, 8]} />
      <meshStandardMaterial color={COLORS.distantMountain} roughness={1} flatShading />
    </mesh>
  </group>
)

const TeaField = () => (
  <group position={[11, -1.52, -18]} rotation={[0, 0.16, 0]}>
    {Array.from({ length: 6 }, (_, rowIndex) => (
      <group key={`tea-row-${rowIndex}`} position={[0, rowIndex * 0.12, rowIndex * 1.12]}>
        <mesh receiveShadow>
          <boxGeometry args={[14, 0.18, 0.78]} />
          <meshStandardMaterial color={COLORS.teaTerrace} roughness={1} />
        </mesh>
        {[-5.2, -2.6, 0, 2.6, 5.2].map((x, bushIndex) => (
          <mesh
            key={`tea-bush-${rowIndex}-${bushIndex}`}
            position={[x, 0.3, 0]}
            scale={[0.7, 0.5 + (bushIndex % 2) * 0.08, 0.6]}
            castShadow
          >
            <sphereGeometry args={[0.85, 7, 5]} />
            <meshStandardMaterial color={rowIndex % 2 === 0 ? COLORS.tea : COLORS.teaHighlight} roughness={1} />
          </mesh>
        ))}
      </group>
    ))}
  </group>
)

const Forest = ({ points }: { points: readonly RoadPoint[] }) => {
  const forestPoints = points.filter((point) => point.distanceMeters % 200 === 0)
  const barkTexture = useMemo(createBarkTexture, [])
  const foliageTexture = useMemo(createFoliageTexture, [])

  useEffect(() => () => {
    barkTexture.dispose()
    foliageTexture.dispose()
  }, [barkTexture, foliageTexture])

  return (
    <group>
      {forestPoints.flatMap((point, index) => {
        const sourceIndex = points.indexOf(point)
        const normal = getNormal(points, sourceIndex)
        const left: [number, number, number] = [
          point.x + normal.x * 6.4,
          point.y - 0.4,
          point.z + normal.z * 6.4,
        ]
        const right: [number, number, number] = [
          point.x - normal.x * 7.0,
          point.y - 0.35,
          point.z - normal.z * 7.0,
        ]
        const tangentLength = Math.hypot(
          points[Math.min(points.length - 1, sourceIndex + 1)].x - points[Math.max(0, sourceIndex - 1)].x,
          points[Math.min(points.length - 1, sourceIndex + 1)].z - points[Math.max(0, sourceIndex - 1)].z,
        ) || 1
        const tangent = {
          x: (points[Math.min(points.length - 1, sourceIndex + 1)].x - points[Math.max(0, sourceIndex - 1)].x) / tangentLength,
          z: (points[Math.min(points.length - 1, sourceIndex + 1)].z - points[Math.max(0, sourceIndex - 1)].z) / tangentLength,
        }
        const shrubs = [-1, 1].flatMap((side) => [0, 1, 2].map((shrubIndex) => {
          const longitudinal = (shrubIndex - 1) * 3.2
          const lateral = 5.8 + shrubIndex * 1.25 + (index % 2) * 0.25
          const shrubPosition: [number, number, number] = [
            point.x + normal.x * lateral * side + tangent.x * longitudinal,
            point.y - 0.45 - shrubIndex * 0.08,
            point.z + normal.z * lateral * side + tangent.z * longitudinal,
          ]
          return (
            <Shrub
              key={`shrub-${index}-${side}-${shrubIndex}`}
              position={shrubPosition}
              scale={[1.25 - shrubIndex * 0.12, 0.65 + shrubIndex * 0.1, 1.05 - shrubIndex * 0.08]}
              foliageTexture={foliageTexture}
            />
          )
        }))
        return [
          <Tree
            key={`tree-left-${index}`}
            position={left}
            scale={0.8 + (index % 3) * 0.1}
            barkTexture={barkTexture}
            foliageTexture={foliageTexture}
          />,
          <Tree
            key={`tree-right-${index}`}
            position={right}
            scale={0.9 + (index % 2) * 0.12}
            barkTexture={barkTexture}
            foliageTexture={foliageTexture}
          />,
          ...shrubs,
        ]
      })}
    </group>
  )
}

export const World: React.FC<WorldProps> = ({ position = [0, 0, 0], scale = 1 }) => (
  <group position={position} scale={scale}>
    <Skybox radius={3500} />
    <AmbientSound />
    <ambientLight intensity={0.45} />
    <directionalLight
      position={[30, 45, 20]}
      intensity={1.7}
      castShadow
      shadow-mapSize-width={1024}
      shadow-mapSize-height={1024}
      shadow-camera-far={140}
      shadow-camera-left={-60}
      shadow-camera-right={80}
      shadow-camera-top={70}
      shadow-camera-bottom={-70}
    />

    <Terrain />
    <DistantLandscape />
    <TeaField />
    <Road points={ROAD_CENTERLINE_POINTS} />
    <CurveWarningSigns points={ROAD_CENTERLINE_POINTS} />
    <UtilityPoles points={ROAD_CENTERLINE_POINTS} />
    <Forest points={ROAD_CENTERLINE_POINTS} />
    <StartGate point={ROUTE_POINTS[0]} nextPoint={ROUTE_POINTS[1]} />
    <RouteSign point={ROUTE_POINTS[0]} nextPoint={ROUTE_POINTS[1]} />
    <GuidanceBoard point={ROUTE_POINTS[0]} nextPoint={ROUTE_POINTS[1]} />
    <KilometerPosts points={ROUTE_POINTS} />
    <FinishMarker
      point={ROUTE_POINTS[ROUTE_POINTS.length - 1]}
      previousPoint={ROUTE_POINTS[ROUTE_POINTS.length - 2]}
    />
    <ViewpointDeck
      point={ROUTE_POINTS[ROUTE_POINTS.length - 1]}
      previousPoint={ROUTE_POINTS[ROUTE_POINTS.length - 2]}
    />

    <mesh position={[18, -0.95, 3]} scale={[1, 0.55, 0.8]} castShadow>
      <sphereGeometry args={[7, 20, 12]} />
      <meshStandardMaterial color={COLORS.bank} roughness={1} />
    </mesh>

    <group position={[0, 0.9, -8]}>
      <SpawnPoint yaw={180} />
    </group>
  </group>
)
