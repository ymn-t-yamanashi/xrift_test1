import { ExtrudeGeometry, Shape } from 'three'

// 警戒標識の角を丸めた薄い金属板。前面はローカル座標の +Z 側。
export const createWarningSignPlateGeometry = (radius: number, thickness = 0.035) => {
  if (!(radius > 0 && thickness > 0)) throw new RangeError('標識板の寸法が不正です')
  const corners = [[0, radius], [-radius, 0], [0, -radius], [radius, 0]]
  const cut = 0.035
  const toward = (a: number[], b: number[]) => [a[0] + (b[0] - a[0]) * cut, a[1] + (b[1] - a[1]) * cut]
  const shape = new Shape()
  for (let i = 0; i < corners.length; i++) {
    const corner = corners[i], before = toward(corner, corners[(i + 3) % 4]), after = toward(corner, corners[(i + 1) % 4])
    if (i === 0) shape.moveTo(before[0], before[1])
    else shape.lineTo(before[0], before[1])
    shape.quadraticCurveTo(corner[0], corner[1], after[0], after[1])
  }
  shape.closePath()
  const geometry = new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 4 })
  geometry.translate(0, 0, -thickness / 2)
  geometry.computeBoundingBox()
  return geometry
}
