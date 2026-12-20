import { BufferGeometry, Color, CylinderGeometry, BoxGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three'

// OpenStreetMap node 4279268485。座標は暫定道路と同じ東・南向きの座標へ変換する。
export const DIGITAL_TOWER_COORDINATES = { latitude: 34.9743249, longitude: 138.4655199 } as const
const originLatitude = 34.9812895, originLongitude = 138.4385976
export const DIGITAL_TOWER_POSITION = {
  x: (DIGITAL_TOWER_COORDINATES.longitude - originLongitude) * 111320 * Math.cos(originLatitude * Math.PI / 180),
  z: (originLatitude - DIGITAL_TOWER_COORDINATES.latitude) * 111320,
}
export const DIGITAL_TOWER_HEIGHT = 95.5
export const DIGITAL_TOWER_PAD_RADIUS = 16
export const DIGITAL_TOWER_SITE_RADIUS = 22
export const isInsideDigitalTowerSite = (x: number, z: number, margin = 0) =>
  Math.hypot(x - DIGITAL_TOWER_POSITION.x, z - DIGITAL_TOWER_POSITION.z) < DIGITAL_TOWER_SITE_RADIUS + margin

// 周囲の推定地形より上に平坦な基礎を置き、外縁を地表へつなぐ。
export const getDigitalTowerBaseHeight = (ground: (x: number, z: number) => number) => {
  const { x, z } = DIGITAL_TOWER_POSITION
  let highest = ground(x, z)
  for (const radius of [4, 8, 12, DIGITAL_TOWER_PAD_RADIUS]) for (let i = 0; i < 24; i += 1) {
    const angle = i / 24 * Math.PI * 2
    highest = Math.max(highest, ground(x + Math.cos(angle) * radius, z + Math.sin(angle) * radius))
  }
  return highest + 0.15
}

export const createDigitalTowerGround = (baseHeight: number, ground: (x: number, z: number) => number) => {
  const { x, z } = DIGITAL_TOWER_POSITION
  const positions = [0, 0, 0], indices: number[] = [], sectors = 48
  for (const radius of [DIGITAL_TOWER_PAD_RADIUS, 19, DIGITAL_TOWER_SITE_RADIUS]) {
    for (let i = 0; i < sectors; i += 1) {
      const angle = i / sectors * Math.PI * 2
      const dx = Math.cos(angle) * radius, dz = Math.sin(angle) * radius
      const surface = ground(x + dx, z + dz) + 0.035
      const height = radius === DIGITAL_TOWER_PAD_RADIUS ? 0
        : radius === 19 ? (surface - baseHeight) * 0.5 : surface - baseHeight
      positions.push(dx, height, dz)
    }
  }
  for (let i = 0; i < sectors; i += 1) indices.push(0, 1 + (i + 1) % sectors, 1 + i)
  for (let ring = 0; ring < 2; ring += 1) for (let i = 0; i < sectors; i += 1) {
    const a = 1 + ring * sectors + i, b = 1 + ring * sectors + (i + 1) % sectors
    indices.push(a, b, a + sectors, b, b + sectors, a + sectors)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// 公表された高さと円形アンテナ段を基に独自生成した概形。
export const createDigitalTowerGeometry = () => {
  const positions: number[] = [], normals: number[] = [], colors: number[] = []
  const up = new Vector3(0, 1, 0)
  const append = (shape: BufferGeometry, position: Vector3, rotation: Quaternion, hex: string) => {
    const flat = shape.toNonIndexed()
    flat.applyMatrix4(new Matrix4().compose(position, rotation, new Vector3(1, 1, 1)))
    const p = flat.getAttribute('position'), n = flat.getAttribute('normal'), color = new Color(hex)
    for (let i = 0; i < p.count; i += 1) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i))
      normals.push(n.getX(i), n.getY(i), n.getZ(i))
      colors.push(color.r, color.g, color.b)
    }
    flat.dispose()
    shape.dispose()
  }
  const identity = new Quaternion()
  const cylinder = (top: number, bottom: number, height: number, y: number, sides: number, color: string) =>
    append(new CylinderGeometry(top, bottom, height, sides), new Vector3(0, y, 0), identity, color)
  const beam = (a: Vector3, b: Vector3, radius: number, color: string) => {
    const direction = b.clone().sub(a), length = direction.length()
    if (length <= 0) return
    append(new CylinderGeometry(radius, radius, length, 5), a.clone().lerp(b, 0.5),
      new Quaternion().setFromUnitVectors(up, direction.normalize()), color)
  }
  const radial = (radius: number, angle: number, y: number) =>
    new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
  const silver = '#aeb5b7', dark = '#697378', louver = '#838b8c', concrete = '#a3a39a'
  cylinder(12.5, 12.5, 6.8, 3.4, 48, concrete)
  cylinder(12.8, 12.8, 0.35, 6.9, 48, dark)
  for (let i = 0; i < 80; i += 1) {
    const angle = i / 80 * Math.PI * 2
    append(new BoxGeometry(0.12, 6.1, 0.35), radial(12.55, angle, 3.35),
      new Quaternion().setFromAxisAngle(up, -angle + Math.PI / 2), louver)
  }
  cylinder(0.72, 1.05, 74, 37, 16, silver)
  cylinder(0.21, 0.48, DIGITAL_TOWER_HEIGHT - 74, (DIGITAL_TOWER_HEIGHT + 74) / 2, 10, silver)
  for (let i = 0; i < 4; i += 1) {
    const angle = i / 4 * Math.PI * 2 + Math.PI / 4
    beam(radial(5.2, angle, 7), radial(0.9, angle, 24), 0.32, dark)
  }
  for (const [height, radius] of [[24, 5.6], [36, 5.1], [48, 4.6], [60, 4.1], [72, 3.6]]) {
    cylinder(radius, radius, 0.34, height, 24, silver)
    for (let i = 0; i < 12; i += 1) {
      const angle = i / 12 * Math.PI * 2, next = (i + 1) / 12 * Math.PI * 2
      beam(radial(0.9, angle, height - 2.2), radial(radius - 0.15, angle, height - 0.2), 0.09, dark)
      beam(radial(radius - 0.12, angle, height + 0.15), radial(radius - 0.12, angle, height + 1.15), 0.055, silver)
      beam(radial(radius - 0.12, angle, height + 1.15), radial(radius - 0.12, next, height + 1.15), 0.055, silver)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}
