import { CanvasTexture, SRGBColorSpace } from 'three'

export const makeTheatreMuseumSignTexture = () => {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 360
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#eff0e5'
  context.fillRect(0, 0, 768, 360)
  context.strokeStyle = '#52785d'
  context.lineWidth = 8
  context.strokeRect(4, 4, 760, 352)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = '#354c3b'
  context.font = 'bold 53px sans-serif'
  context.fillText('劇場ミュージアム', 384, 68, 720)
  context.fillStyle = '#52785d'
  context.font = 'bold 81px sans-serif'
  context.fillText('てあとろん', 384, 157, 720)
  context.fillStyle = '#42684e'
  context.fillRect(12, 222, 744, 126)
  context.fillStyle = '#f4f1de'
  context.font = 'bold 31px sans-serif'
  context.fillText('← ここ左折', 127, 284, 220)
  context.font = 'bold 43px sans-serif'
  context.fillText('入場無料', 363, 284, 230)
  context.font = 'bold 34px sans-serif'
  context.fillText('休憩所あり', 622, 284, 246)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

