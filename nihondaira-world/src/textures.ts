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

const fillWrappedEllipse = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  rotation: number,
) => {
  for (const offsetX of [-width, 0, width]) {
    for (const offsetY of [-height, 0, height]) {
      context.beginPath()
      context.ellipse(x + offsetX, y + offsetY, radiusX, radiusY, rotation, 0, Math.PI * 2)
      context.fill()
    }
  }
}

export const createRoadTexture = () => createTexture(256, 256, (context, width, height) => {
  context.fillStyle = '#3b3e3d'
  context.fillRect(0, 0, width, height)

  for (let index = 0; index < 1440; index += 1) {
    const shade = 45 + Math.floor(sample(index + 4) * 48)
    const alpha = 0.1 + sample(index + 11) * 0.24
    const size = 0.6 + sample(index + 19) * 2.4
    context.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 1}, ${alpha})`
    context.fillRect(
      sample(index + 27) * width,
      sample(index + 35) * height,
      size,
      size * (0.5 + sample(index + 43)),
    )
  }

  for (let index = 0; index < 24; index += 1) {
    const shade = 46 + Math.floor(sample(index + 201) * 38)
    const alpha = 0.035 + sample(index + 209) * 0.055
    context.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 1}, ${alpha})`
    fillWrappedEllipse(
      context,
      width,
      height,
      sample(index + 217) * width,
      sample(index + 225) * height,
      7 + sample(index + 233) * 20,
      12 + sample(index + 241) * 35,
      (sample(index + 249) - 0.5) * 0.28,
    )
  }

  for (const center of [0.28, 0.4, 0.6, 0.72]) {
    const trackX = center * width
    const track = context.createLinearGradient(trackX - 7, 0, trackX + 7, 0)
    track.addColorStop(0, 'rgba(27, 29, 29, 0)')
    track.addColorStop(0.35, 'rgba(27, 29, 29, 0.035)')
    track.addColorStop(0.5, 'rgba(27, 29, 29, 0.07)')
    track.addColorStop(0.65, 'rgba(27, 29, 29, 0.035)')
    track.addColorStop(1, 'rgba(27, 29, 29, 0)')
    context.fillStyle = track
    context.fillRect(trackX - 7, 0, 14, height)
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

export const createTerrainTexture = () => createTexture(512, 512, (context, width, height) => {
  context.fillStyle = '#526c43'
  context.fillRect(0, 0, width, height)

  const patchColors = [
    [54, 75, 48],
    [102, 102, 64],
    [39, 64, 45],
    [121, 115, 73],
  ] as const

  for (let index = 0; index < 180; index += 1) {
    const [red, green, blue] = patchColors[Math.floor(sample(index + 271) * patchColors.length)]
    context.fillStyle = `rgba(${red}, ${green}, ${blue}, ${0.1 + sample(index + 279) * 0.18})`
    fillWrappedEllipse(
      context,
      width,
      height,
      sample(index + 287) * width,
      sample(index + 295) * height,
      5 + sample(index + 303) * 28,
      4 + sample(index + 311) * 22,
      (sample(index + 319) - 0.5) * 0.9,
    )
  }

  context.lineCap = 'round'
  for (let index = 0; index < 2600; index += 1) {
    const x = sample(index + 327) * width
    const y = sample(index + 335) * height
    const length = 2 + sample(index + 343) * 6
    const angle = (sample(index + 351) - 0.5) * 1.4
    const shade = 42 + Math.floor(sample(index + 359) * 75)
    const alpha = 0.14 + sample(index + 367) * 0.24
    context.strokeStyle = `rgba(${shade - 8}, ${shade}, ${shade - 15}, ${alpha})`
    context.lineWidth = 0.8 + sample(index + 375) * 0.9

    for (const offsetX of [-width, 0, width]) {
      for (const offsetY of [-height, 0, height]) {
        context.beginPath()
        context.moveTo(x + offsetX, y + offsetY)
        context.lineTo(x + offsetX + Math.cos(angle) * length, y + offsetY + Math.sin(angle) * length)
        context.stroke()
      }
    }
  }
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
  context.fillStyle = '#617853'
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
