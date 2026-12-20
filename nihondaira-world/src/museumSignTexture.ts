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


// 実在ロゴや画像を使わず、案内の文字と矢印を描く。
export const makePerformingArtsParkSignTexture = () => {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 204
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#edf0e6'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.strokeStyle = '#315e81'
  context.lineWidth = 9
  context.strokeRect(5, 5, 758, 194)
  context.fillStyle = '#315e81'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = 'bold 83px sans-serif'
  context.fillText('舞台芸術公園', 340, 70, 625)
  context.font = 'bold 39px sans-serif'
  context.fillText('Performing Arts Park', 340, 151, 625)
  context.font = 'bold 72px sans-serif'
  context.fillText('←', 699, 101, 95)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
