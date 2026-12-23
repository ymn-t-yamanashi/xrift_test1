import { drawRoadNumerals } from './roadNumerals'

// 左側通行のため、反対車線では文字の上下と左右を同時に反転する。
export const getPavementNumberUv = (side: -1 | 1, lateral: number, station: number): [number, number] =>
  side === -1 ? [lateral, station] : [1 - lateral, 1 - station]

// 標識令の最高速度（323）は白地、青い数字、赤い枠。
export const SPEED_SIGN_COLORS = {
  background: '#f7f5ee',
  border: '#c82f2b',
  number: '#17549a',
  back: '#969b9d',
} as const

export const drawSpeedLimitSign = (context: CanvasRenderingContext2D, speedKph: number) => {
  context.clearRect(0, 0, 256, 256)
  context.beginPath()
  context.arc(128, 128, 112, 0, Math.PI * 2)
  context.fillStyle = SPEED_SIGN_COLORS.background
  context.fill()
  context.lineWidth = 20
  context.strokeStyle = SPEED_SIGN_COLORS.border
  context.stroke()
  context.fillStyle = SPEED_SIGN_COLORS.number
  if (drawRoadNumerals(context, String(speedKph), 79, 80, 98, 96, 'sign')) return
  context.font = 'bold 112px sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(String(speedKph), 128, 132)
}

// 数字の実際のインク領域を面の内側に合わせ、縦長の路面表示を保つ。
export const drawPavementNumber = (context: CanvasRenderingContext2D, text: string, color: string, size: number) => {
  context.clearRect(0, 0, size, size)
  context.fillStyle = color
  if (drawRoadNumerals(context, text, size * 0.05, size * 0.05, size * 0.9, size * 0.9, 'pavement')) return
  context.font = 'bold 390px sans-serif'
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  const metrics = context.measureText(text)
  const left = metrics.actualBoundingBoxLeft
  const right = metrics.actualBoundingBoxRight
  const ascent = metrics.actualBoundingBoxAscent
  const descent = metrics.actualBoundingBoxDescent
  const width = left + right
  const height = ascent + descent
  if (!(width > 0 && height > 0)) return
  context.save()
  context.translate(size / 2, size / 2)
  context.scale(size * 0.9 / width, size * 0.9 / height)
  context.fillText(text, (left - right) / 2, (ascent - descent) / 2)
  context.restore()
}
