import { RigidBody } from '@react-three/rapier'
import { Seat, SpawnPoint, useWorldAudio, Vehicle } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, SRGBColorSpace } from 'three'
import { Skybox } from './components/Skybox'
import { COLORS, WORLD_CONFIG } from './constants'
import { ROUTE_POINTS, type RoutePoint } from './route'

export interface WorldProps {
  position?: [number, number, number]
  scale?: number
}

interface SegmentDecoration {
  angle: number
  length: number
  midpoint: RoutePoint
}

const getNormal = (points: readonly RoutePoint[], index: number) => {
  const previous = points[Math.max(0, index - 1)]
  const next = points[Math.min(points.length - 1, index + 1)]
  const dx = next.x - previous.x
  const dz = next.z - previous.z
  const length = Math.hypot(dx, dz) || 1
  return { x: -dz / length, z: dx / length }
}

const getSegments = (points: readonly RoutePoint[]): SegmentDecoration[] =>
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

const createRoadGeometry = (points: readonly RoutePoint[], width: number) => {
  const vertices: number[] = []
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
  })

  for (let index = 0; index < points.length - 1; index += 1) {
    const current = index * 2
    const next = current + 2
    indices.push(current, next, current + 1, current + 1, next, next + 1)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const createTerrainGeometry = (size: number) => {
  const cells = 24
  const vertices: number[] = []
  const indices: number[] = []
  const halfSize = size / 2

  for (let zIndex = 0; zIndex <= cells; zIndex += 1) {
    for (let xIndex = 0; xIndex <= cells; xIndex += 1) {
      const x = (xIndex / cells) * size - halfSize + 16
      const z = (zIndex / cells) * size - halfSize
      const ridge = Math.exp(-(((x - 18) ** 2) / 900 + ((z + 4) ** 2) / 1300)) * 0.95
      const shoulder = Math.exp(-(((x - 42) ** 2) / 500 + ((z - 18) ** 2) / 900)) * 0.55
      const rolling = Math.sin(x * 0.13) * 0.12 + Math.cos(z * 0.11) * 0.1
      const y = -1.75 + ridge + shoulder + rolling
      vertices.push(x, y, z)
    }
  }

  for (let zIndex = 0; zIndex < cells; zIndex += 1) {
    for (let xIndex = 0; xIndex < cells; xIndex += 1) {
      const current = zIndex * (cells + 1) + xIndex
      const nextRow = current + cells + 1
      indices.push(current, nextRow, current + 1, current + 1, nextRow, nextRow + 1)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const Tree = ({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) => (
  <group position={position} scale={scale}>
    <mesh position={[0, 0.8, 0]} castShadow>
      <cylinderGeometry args={[0.12, 0.18, 1.6, 6]} />
      <meshStandardMaterial color={COLORS.trunk} roughness={1} />
    </mesh>
    <mesh position={[0, 1.9, 0]} castShadow>
      <coneGeometry args={[1.05, 2.5, 7]} />
      <meshStandardMaterial color={COLORS.foliage} roughness={1} />
    </mesh>
  </group>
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
          <meshStandardMaterial color={COLORS.roadLine} roughness={0.8} />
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

const Guardrails = ({ points }: { points: readonly RoutePoint[] }) => {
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

const Road = ({ points }: { points: readonly RoutePoint[] }) => {
  const roadGeometry = useMemo(
    () => createRoadGeometry(points, WORLD_CONFIG.roadWidth),
    [points],
  )
  const segments = useMemo(() => getSegments(points), [points])

  return (
    <>
      <RigidBody type="fixed" colliders="trimesh" friction={1} restitution={0}>
        <mesh geometry={roadGeometry} receiveShadow castShadow>
          <meshStandardMaterial color={COLORS.road} roughness={0.95} metalness={0.05} />
        </mesh>
      </RigidBody>
      <RoadMarkings segments={segments} />
      <Guardrails points={points} />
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
      makeSignTexture(['運転する', '前後・左右で操作']),
      makeSignTexture(['安全案内', '酔ったら停止・休憩']),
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

const ParkwayVehicle = ({ point, nextPoint }: { point: RoutePoint; nextPoint: RoutePoint }) => {
  const rotation = Math.atan2(nextPoint.x - point.x, nextPoint.z - point.z) + Math.PI
  const speedRef = useRef(0)

  return (
    <Vehicle
      id="nihondaira-shuttle"
      position={[point.x, point.y + 0.55, point.z]}
      rotation={[0, rotation, 0]}
      onDrive={(input, delta, vehicle) => {
        const frameDelta = Math.min(Math.max(delta, 0), 0.05)
        const targetSpeed = input.forward * (input.forward < 0 ? 2.2 : 5.2)
        const smoothing = 1 - Math.exp(-4.5 * frameDelta)
        speedRef.current += (targetSpeed - speedRef.current) * smoothing
        const steeringAmount = Math.min(Math.abs(speedRef.current) / 2.5, 1)
        vehicle.rotateY(-input.right * 0.7 * steeringAmount * frameDelta)
        vehicle.translateZ(-speedRef.current * frameDelta)
      }}
    >
      <mesh position={[0, 0, 0]} castShadow>
        <boxGeometry args={[1.8, 0.45, 3.4]} />
        <meshStandardMaterial color="#45535b" metalness={0.35} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.43, 0.25]} castShadow>
        <boxGeometry args={[1.45, 0.52, 1.55]} />
        <meshStandardMaterial color="#71818a" metalness={0.2} roughness={0.65} />
      </mesh>
      {[-0.98, 0.98].map((x) =>
        [-1.08, 1.08].map((z) => (
          <mesh key={`wheel-${x}-${z}`} position={[x, -0.25, z]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.34, 0.34, 0.16, 12]} />
            <meshStandardMaterial color="#202326" roughness={0.95} />
          </mesh>
        )),
      )}
      {[-0.6, 0.6].map((x) => (
        <mesh key={`lamp-${x}`} position={[x, 0.05, -1.73]}>
          <boxGeometry args={[0.28, 0.13, 0.05]} />
          <meshStandardMaterial color="#f5e7a2" emissive="#6b5c25" emissiveIntensity={0.3} />
        </mesh>
      ))}
      <Seat
        id="nihondaira-shuttle-driver"
        driver
        position={[0, 0.76, 0.28]}
        exitOffset={{ forward: 0.8, right: 1.2, up: 0.1 }}
        interactionText="運転する"
      >
        <mesh position={[0, -0.34, 0.1]}>
          <boxGeometry args={[0.85, 0.12, 0.75]} />
          <meshStandardMaterial color="#2f3d43" roughness={0.85} />
        </mesh>
      </Seat>
    </Vehicle>
  )
}

const Terrain = () => {
  const geometry = useMemo(() => createTerrainGeometry(WORLD_CONFIG.terrainSize), [])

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
    <mesh position={[0, -1.55, -70]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[260, 140]} />
      <meshStandardMaterial color={COLORS.sea} roughness={1} metalness={0.05} />
    </mesh>
    <mesh position={[-42, 3.5, -78]} scale={[1.8, 1.0, 1.0]}>
      <coneGeometry args={[17, 15, 8]} />
      <meshStandardMaterial color={COLORS.distantMountain} roughness={1} flatShading />
    </mesh>
    <mesh position={[0, 2.2, -88]} scale={[2.8, 0.8, 1.0]}>
      <coneGeometry args={[24, 12, 9]} />
      <meshStandardMaterial color={COLORS.distantHaze} roughness={1} flatShading />
    </mesh>
    <mesh position={[48, 4.2, -76]} scale={[1.6, 1.2, 1.0]}>
      <coneGeometry args={[18, 18, 8]} />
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

const Forest = ({ points }: { points: readonly RoutePoint[] }) => (
  <group>
    {points.filter((_, index) => index % 2 === 0).flatMap((point, index) => {
      const sourceIndex = index * 2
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
      return [
        <Tree key={`tree-left-${index}`} position={left} scale={0.8 + (index % 3) * 0.1} />,
        <Tree key={`tree-right-${index}`} position={right} scale={0.9 + (index % 2) * 0.12} />,
      ]
    })}
  </group>
)

export const World: React.FC<WorldProps> = ({ position = [0, 0, 0], scale = 1 }) => (
  <group position={position} scale={scale}>
    <Skybox radius={500} />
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
    <Road points={ROUTE_POINTS} />
    <Forest points={ROUTE_POINTS} />
    <StartGate point={ROUTE_POINTS[0]} nextPoint={ROUTE_POINTS[1]} />
    <RouteSign point={ROUTE_POINTS[0]} nextPoint={ROUTE_POINTS[1]} />
    <GuidanceBoard point={ROUTE_POINTS[0]} nextPoint={ROUTE_POINTS[1]} />
    <ParkwayVehicle point={ROUTE_POINTS[0]} nextPoint={ROUTE_POINTS[1]} />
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

    <group position={[0, 0.9, -3]}>
      <SpawnPoint />
    </group>
  </group>
)
