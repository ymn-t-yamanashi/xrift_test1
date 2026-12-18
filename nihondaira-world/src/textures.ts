import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { COLORS } from './constants'

type DrawTexture = (context: CanvasRenderingContext2D, width: number, height: number) => void

const createTexture = (width: number, height: number, draw: DrawTexture) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('テクスチャ用Canvasを作成できません')

  draw(context, width, height)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  return texture
}

const sample = (seed: number) => {
  const value = Math.sin(seed * 12.9898) * 43758.5453
  return value - Math.floor(value)
}

export const createRoadTexture = () => createTexture(256, 256, (context, width, height) => {
  context.fillStyle = '#343736'
  context.fillRect(0, 0, width, height)

  for (let index = 0; index < 720; index += 1) {
    const shade = 48 + Math.floor(sample(index + 4) * 30)
    const alpha = 0.12 + sample(index + 11) * 0.22
    const size = 1 + sample(index + 19) * 2.4
    context.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 1}, ${alpha})`
    context.fillRect(
      sample(index + 27) * width,
      sample(index + 35) * height,
      size,
      size * (0.5 + sample(index + 43)),
    )
  }

  context.lineCap = 'round'
  for (let index = 0; index < 12; index += 1) {
    context.strokeStyle = `rgba(18, 20, 20, ${0.08 + sample(index + 51) * 0.1})`
    context.lineWidth = 1 + sample(index + 59) * 2
    context.beginPath()
    const x = sample(index + 67) * width
    context.moveTo(x, 0)
    context.lineTo(x + (sample(index + 75) - 0.5) * 24, height)
    context.stroke()
  }

  const centerLineWidth = width * 0.14 / 6
  context.fillStyle = COLORS.roadCenterLine
  context.fillRect((width - centerLineWidth) / 2, 0, centerLineWidth, height)
  context.fillStyle = '#f1aa58'
  context.fillRect((width - centerLineWidth * 0.24) / 2, 0, centerLineWidth * 0.24, height)
})

export const createBarkTexture = () => createTexture(128, 256, (context, width, height) => {
  context.fillStyle = '#4c3021'
  context.fillRect(0, 0, width, height)

  for (let index = 0; index < 24; index += 1) {
    const x = (index / 24) * width + (sample(index + 83) - 0.5) * 5
    context.strokeStyle = `rgba(${65 + Math.floor(sample(index + 91) * 42)}, ${37 + Math.floor(sample(index + 99) * 25)}, 24, ${0.35 + sample(index + 107) * 0.35})`
    context.lineWidth = 1 + sample(index + 115) * 2
    context.beginPath()
    context.moveTo(x, 0)
    context.bezierCurveTo(x - 5, height * 0.3, x + 5, height * 0.65, x, height)
    context.stroke()
  }

  for (let index = 0; index < 8; index += 1) {
    context.fillStyle = `rgba(32, 22, 16, ${0.18 + sample(index + 123) * 0.16})`
    context.beginPath()
    context.ellipse(
      sample(index + 131) * width,
      sample(index + 139) * height,
      3 + sample(index + 147) * 5,
      2 + sample(index + 155) * 4,
      0,
      0,
      Math.PI * 2,
    )
    context.fill()
  }
})

export const createFoliageTexture = () => createTexture(256, 256, (context, width, height) => {
  context.fillStyle = '#355c39'
  context.fillRect(0, 0, width, height)

  for (let index = 0; index < 260; index += 1) {
    const green = 66 + Math.floor(sample(index + 163) * 68)
    const alpha = 0.16 + sample(index + 171) * 0.3
    const radius = 1.5 + sample(index + 179) * 5.5
    context.fillStyle = `rgba(${28 + Math.floor(green * 0.35)}, ${green}, ${35 + Math.floor(green * 0.28)}, ${alpha})`
    context.beginPath()
    context.arc(sample(index + 187) * width, sample(index + 195) * height, radius, 0, Math.PI * 2)
    context.fill()
  }
})
