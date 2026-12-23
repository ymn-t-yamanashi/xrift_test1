// 標識令の最高速度標示を参考にした、現地で使用する数字の独自の輪郭。
type NumeralStyle = 'sign' | 'pavement'

const roundedContour = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rx: number, ry: number) => {
  const k = 0.55228475
  ctx.moveTo(x + rx, y)
  ctx.lineTo(x + w - rx, y)
  ctx.bezierCurveTo(x + w - rx + rx * k, y, x + w, y + ry - ry * k, x + w, y + ry)
  ctx.lineTo(x + w, y + h - ry)
  ctx.bezierCurveTo(x + w, y + h - ry + ry * k, x + w - rx + rx * k, y + h, x + w - rx, y + h)
  ctx.lineTo(x + rx, y + h)
  ctx.bezierCurveTo(x + rx - rx * k, y + h, x, y + h - ry + ry * k, x, y + h - ry)
  ctx.lineTo(x, y + ry)
  ctx.bezierCurveTo(x, y + ry - ry * k, x + rx - rx * k, y, x + rx, y)
  ctx.closePath()
}

const drawNumeral = (ctx: CanvasRenderingContext2D, digit: string, style: NumeralStyle) => {
  const sx = style === 'pavement' ? 0.30 : 0.24
  const sy = style === 'pavement' ? 0.035 : 0.095
  ctx.beginPath()
  if (digit === '0') {
    const ry = style === 'pavement' ? 0.075 : 0.24
    roundedContour(ctx, 0, 0, 1, 1, 0.48, ry)
    roundedContour(ctx, sx, sy, 1 - 2 * sx, 1 - 2 * sy, (1 - 2 * sx) * 0.48, ry * 0.65)
  } else if (digit === '4') {
    const points = [[0.48, 0], [1 - sx, 0], [0.26, 0.64], [1 - sx, 0.64],
      [1 - sx, 0], [1, 0], [1, 1], [1 - sx, 1], [1 - sx, 0.64 + sy], [0, 0.64 + sy], [0, 0.64]]
    ctx.moveTo(points[0][0], points[0][1])
    for (const [x, y] of points.slice(1)) ctx.lineTo(x, y)
    ctx.closePath()
  } else if (digit === '5') {
    ctx.moveTo(1, 0); ctx.lineTo(0, 0); ctx.lineTo(0, 0.53)
    ctx.lineTo(sx, 0.53); ctx.lineTo(sx, 0.49)
    ctx.bezierCurveTo(0.58, 0.44, 1 - sx, 0.49, 1 - sx, 0.65)
    ctx.lineTo(1 - sx, 0.85)
    ctx.bezierCurveTo(1 - sx, 1 - sy, sx, 1 - sy, sx, 0.85)
    ctx.lineTo(sx, 0.74); ctx.lineTo(0, 0.74); ctx.lineTo(0, 0.85)
    ctx.bezierCurveTo(0, 1.05, 1, 1.05, 1, 0.85)
    ctx.lineTo(1, 0.65)
    ctx.bezierCurveTo(1, 0.40, 0.58, 0.34, sx, 0.41)
    ctx.lineTo(sx, sy); ctx.lineTo(1, sy); ctx.closePath()
  }
  ctx.fill('evenodd')
}

// 輪郭は文字フォントに依存しない。未対応の数字は呼び出し側で描画する。
export const drawRoadNumerals = (
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, height: number, style: NumeralStyle,
) => {
  if (!/^[045]+$/.test(text)) return false
  const gapRatio = style === 'pavement' ? 0.4 : 0.3
  const digitWidth = width / (text.length + (text.length - 1) * gapRatio)
  for (let i = 0; i < text.length; i++) {
    ctx.save()
    ctx.translate(x + i * digitWidth * (1 + gapRatio), y)
    ctx.scale(digitWidth, height)
    drawNumeral(ctx, text[i], style)
    ctx.restore()
  }
  return true
}
