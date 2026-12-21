export const BROADLEAF_SPRAY_ATLAS_SIZE = 512
export const BROADLEAF_SPRAY_VARIANTS = 4
export const BROADLEAF_SPRAY_WHITE_UV = 0.0225

// Canvasの上下反転を考慮し、UVの下段から区画を数える。
export const getBroadleafSprayUv = (u: number, v: number, seed: number): [number, number] => {
  const variant = ((Math.floor(seed) % BROADLEAF_SPRAY_VARIANTS) + BROADLEAF_SPRAY_VARIANTS) % BROADLEAF_SPRAY_VARIANTS
  return [(variant % 2 + u) / 2, (Math.floor(variant / 2) + v) / 2]
}

const sample = (seed: number) => {
  const value = Math.sin(seed * 12.9898) * 43758.5453
  return value - Math.floor(value)
}

// 形と枝分かれの異なる4種類の枝葉を共有画像に描く。
export const drawBroadleafSprayAtlas = (context: CanvasRenderingContext2D) => {
  context.clearRect(0, 0, BROADLEAF_SPRAY_ATLAS_SIZE, BROADLEAF_SPRAY_ATLAS_SIZE)
  for (let variant = 0; variant < BROADLEAF_SPRAY_VARIANTS; variant++) {
    context.save()
    context.translate(variant % 2 * 256, (1 - Math.floor(variant / 2)) * 256)
    context.beginPath()
    context.rect(0, 0, 256, 256)
    context.clip()
    context.lineCap = 'round'
    const line = (x: number, y: number, ex: number, ey: number, width: number, bend: number) => {
      context.strokeStyle = '#77704a'
      context.lineWidth = width
      context.beginPath()
      context.moveTo(x, y)
      context.quadraticCurveTo((x + ex) / 2 + bend, (y + ey) / 2, ex, ey)
      context.stroke()
    }
    const leaf = (x: number, y: number, angle: number, length: number, seed: number) => {
      context.save()
      context.translate(x, y)
      context.rotate(angle)
      const shade = 105 + Math.floor(sample(seed) * 48)
      const width = 0.32 + variant * 0.025
      context.fillStyle = `rgb(${Math.floor(shade * (0.81 + variant * 0.012))}, ${shade}, ${Math.floor(shade * (0.73 - variant * 0.012))})`
      context.beginPath()
      context.moveTo(0, 0)
      context.quadraticCurveTo(length * 0.43, -length * width, length, 0)
      context.quadraticCurveTo(length * 0.52, length * width * 0.88, 0, 0)
      context.fill()
      context.strokeStyle = 'rgba(173, 180, 115, 0.5)'
      context.lineWidth = 0.8
      context.beginPath()
      context.moveTo(1, 0)
      context.lineTo(length * 0.83, 0)
      context.stroke()
      context.restore()
    }
    const bend = [-10, 14, -19, 8][variant]
    line(128, 249, 128, 20, 3, bend)
    const count = [12, 10, 14, 11][variant]
    for (let branch = 0; branch < count; branch++) {
      const t = (branch + 1) / (count + 1)
      const side = branch % 2 ? 1 : -1
      // 主枝の二次曲線上から枝を伸ばす。
      const x = 128 + 2 * (1 - t) * t * bend, y = 249 - t * 229
      const ex = x + side * (78 - t * 38 + sample(branch + variant * 113 + 803) * 9)
      const ey = y - 28 - sample(branch + variant * 113 + 809) * 18
      const curve = side * (2 + variant)
      line(x, y, ex, ey, 1.8, curve)
      const leaves = 6 + variant % 2
      for (let n = 0; n < leaves; n++) {
        const f = 0.14 + n / (leaves - 1) * 0.80
        const lx = x + (ex - x) * f + 2 * (1 - f) * f * curve
        const ly = y + (ey - y) * f
        const seed = branch * 11 + n + variant * 1201 + 829
        const angle = Math.atan2(ey - y, ex - x) + (n % 2 ? 1 : -1) * (0.65 + sample(seed + 1) * 0.26)
        leaf(lx, ly, angle, 22 + sample(seed) * 13, seed + 3)
      }
    }
    leaf(128, 28, -Math.PI / 2, 22, 913 + variant)
    // 立体葉と細枝が参照する白い領域。
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, 24, 24)
    context.fillRect(0, 232, 24, 24)
    context.restore()
  }
}
