export type CurveWarningKind = 'curve' | 'reverse-curve'

// 道路標識一覧の202・204を参考に描いた警戒標識の図柄。
export const drawCurveWarningSign = (
  context: CanvasRenderingContext2D, kind: CurveWarningKind, direction: -1 | 1 = 1,
) => {
  context.clearRect(0, 0, 256, 256)
  const diamond = (inset: number) => {
    context.beginPath()
    context.moveTo(128, inset)
    context.lineTo(256 - inset, 128)
    context.lineTo(128, 256 - inset)
    context.lineTo(inset, 128)
    context.closePath()
  }
  diamond(4)
  context.fillStyle = '#f4c529'
  context.fill()
  diamond(13)
  context.strokeStyle = '#282720'
  context.lineWidth = 5
  context.lineJoin = 'round'
  context.stroke()

  context.save()
  if (direction === -1) {
    context.translate(256, 0)
    context.scale(-1, 1)
  }
  context.strokeStyle = '#22221e'
  context.fillStyle = '#22221e'
  context.lineWidth = 21
  context.lineCap = 'butt'
  context.beginPath()
  if (kind === 'curve') {
    context.moveTo(83, 180)
    context.bezierCurveTo(91, 134, 119, 107, 166, 98)
  } else {
    context.moveTo(98, 197)
    context.bezierCurveTo(96, 147, 158, 151, 160, 103)
    context.lineTo(160, 83)
  }
  context.stroke()
  context.beginPath()
  if (kind === 'curve') {
    context.moveTo(198, 92)
    context.lineTo(156, 75)
    context.lineTo(163, 120)
  } else {
    context.moveTo(160, 54)
    context.lineTo(139, 93)
    context.lineTo(181, 93)
  }
  context.closePath()
  context.fill()
  context.restore()
}
