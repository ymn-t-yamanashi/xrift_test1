import { CanvasTexture, ClampToEdgeWrapping, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three'
import { createRoadPaintPixels, ROAD_PAINT_HEIGHT, ROAD_PAINT_WIDTH } from './roadPaint'
import { createRoadSurfacePixels, ROAD_SURFACE_TEXTURE_SIZE } from './roadSurface'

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

export const createRoadPaintTexture = (hex: string) => {
  const rgb = Number.parseInt(hex.slice(1), 16)
  const base: [number, number, number] = [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255]
  const texture = createTexture(ROAD_PAINT_WIDTH, ROAD_PAINT_HEIGHT, (context, width, height) => {
    const image = context.createImageData(width, height)
    image.data.set(createRoadPaintPixels(base))
    context.putImageData(image, 0, 0)
  })
  texture.wrapS = ClampToEdgeWrapping
  texture.anisotropy = 4
  return texture
}

export const createRoadTexture = () => createTexture(ROAD_SURFACE_TEXTURE_SIZE, ROAD_SURFACE_TEXTURE_SIZE, (context, width, height) => {
  const image = context.createImageData(width, height)
  image.data.set(createRoadSurfacePixels())
  context.putImageData(image, 0, 0)

  context.lineCap = 'round'
  for (let index = 0; index < 24; index += 1) {
    const x = sample(index + 51) * width
    const y = sample(index + 59) * height
    const length = 12 + sample(index + 67) * 36
    const drift = (sample(index + 75) - 0.5) * 14
    context.strokeStyle = `rgba(26, 27, 27, ${0.035 + sample(index + 83) * 0.045})`
    context.lineWidth = 0.55 + sample(index + 91) * 0.55
    for (const offsetX of [-width, 0, width]) {
      for (const offsetY of [-height, 0, height]) {
        context.beginPath()
        context.moveTo(x + offsetX, y + offsetY)
        context.lineTo(x + offsetX + drift * 0.4, y + offsetY + length * 0.45)
        context.lineTo(x + offsetX + drift, y + offsetY + length)
        context.stroke()
      }
    }
  }

})

export const createRoadRoughnessTexture = () => {
  const texture = createTexture(256, 256, (context, width, height) => {
    const image = context.createImageData(width, height)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = y * width + x
        const u = x / width
        const leftTrack = Math.max(0, 1 - Math.abs(u - 0.36) / 0.035) * 0.05
        const rightTrack = Math.max(0, 1 - Math.abs(u - 0.64) / 0.035) * 0.05
        const polishedTracks = leftTrack + rightTrack
        const roughness = Math.max(0.72, Math.min(0.98,
          0.82 + sample(index + 1201) * 0.16 - polishedTracks + (sample(index + 1301) - 0.5) * 0.035,
        ))
        const value = Math.round(roughness * 255)
        const pixel = index * 4
        image.data[pixel] = value
        image.data[pixel + 1] = value
        image.data[pixel + 2] = value
        image.data[pixel + 3] = 255
      }
    }
    context.putImageData(image, 0, 0)
  })
  texture.colorSpace = NoColorSpace
  return texture
}

// 茶色の防護柵に見える淡い地衣類状の斑点を独立に生成する。
export const createWeatheredGuardrailTexture = () => createTexture(512, 128, (context, width, height) => {
  context.fillStyle = '#806b53'
  context.fillRect(0, 0, width, height)
  for (let index = 0; index < 2200; index += 1) {
    const shade = 65 + Math.floor(sample(index + 1201) * 62)
    context.fillStyle = `rgba(${shade}, ${shade - 6}, ${shade - 13}, 0.18)`
    const x = sample(index + 1209) * width
    const y = sample(index + 1217) * height
    const size = 0.5 + sample(index + 1225) * 1.2
    fillWrappedEllipse(context, width, height, x, y, size, size * 2.4, 0)
  }
  for (let cluster = 0; cluster < 58; cluster += 1) {
    const x = sample(cluster + 1301) * width
    const y = sample(cluster + 1311) * height
    const spread = 2 + sample(cluster + 1321) * 5
    for (let lobe = 0; lobe < 7; lobe += 1) {
      const seed = cluster * 11 + lobe
      const shade = 165 + Math.floor(sample(seed + 1331) * 40)
      context.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade - 10}, ${0.48 + sample(seed + 1341) * 0.32})`
      const angle = sample(seed + 1351) * Math.PI * 2
      const radius = sample(seed + 1361) * spread
      const size = 1.0 + sample(seed + 1371) * 1.7
      fillWrappedEllipse(context, width, height,
        x + Math.cos(angle) * radius, y + Math.sin(angle) * radius * 2.4,
        size, size * 2.4, 0)
    }
  }
})

export const createRetainingWallTexture = () => createTexture(512, 512, (context, width, height) => {
  context.fillStyle = '#96948e'
  context.fillRect(0, 0, width, height)

  for (let index = 0; index < 4600; index += 1) {
    const shade = 76 + Math.floor(sample(index + 701) * 76)
    const alpha = 0.035 + sample(index + 709) * 0.10
    const size = 0.5 + sample(index + 717) * 2.2
    context.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${alpha})`
    const x = sample(index + 725) * width
    const y = sample(index + 733) * height
    fillWrappedEllipse(
      context,
      width,
      height,
      x,
      y,
      size * (0.7 + sample(index + 741) * 1.4),
      size * (0.35 + sample(index + 749) * 0.75),
      sample(index + 757) * Math.PI,
    )
  }

  for (let index = 0; index < 28; index += 1) {
    const x = sample(index + 801) * width
    const streakWidth = 2 + sample(index + 809) * 12
    const streak = context.createLinearGradient(x, 0, x + streakWidth, 0)
    const shade = 58 + Math.floor(sample(index + 817) * 28)
    streak.addColorStop(0, `rgba(${shade}, ${shade}, ${shade}, 0)`)
    streak.addColorStop(0.5, `rgba(${shade}, ${shade}, ${shade}, ${0.015 + sample(index + 825) * 0.035})`)
    streak.addColorStop(1, `rgba(${shade}, ${shade}, ${shade}, 0)`)
    context.fillStyle = streak
    context.fillRect(x - width, 0, streakWidth * 3, height)
    context.fillRect(x, 0, streakWidth * 3, height)
    context.fillRect(x + width, 0, streakWidth * 3, height)
  }

  context.fillStyle = 'rgba(55, 55, 51, 0.13)'
  context.fillRect(0, 0, width, 2)
  context.fillRect(0, height - 2, width, 2)
  context.fillRect(0, 0, 2, height)
  context.fillRect(width - 2, 0, 2, height)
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
  context.fillStyle = '#718466'
  context.fillRect(0, 0, width, height)

  for (let index = 0; index < 48; index += 1) {
    const green = 60 + Math.floor(sample(index + 401) * 58)
    context.fillStyle = `rgba(${30 + Math.floor(green * 0.38)}, ${green}, ${32 + Math.floor(green * 0.3)}, ${0.06 + sample(index + 409) * 0.12})`
    fillWrappedEllipse(
      context,
      width,
      height,
      sample(index + 417) * width,
      sample(index + 425) * height,
      8 + sample(index + 433) * 20,
      7 + sample(index + 441) * 16,
      (sample(index + 449) - 0.5) * 1.2,
    )
  }

  for (let index = 0; index < 380; index += 1) {
    const green = 74 + Math.floor(sample(index + 163) * 72)
    context.fillStyle = `rgba(${32 + Math.floor(green * 0.36)}, ${green}, ${34 + Math.floor(green * 0.3)}, ${0.15 + sample(index + 171) * 0.24})`
    fillWrappedEllipse(
      context,
      width,
      height,
      sample(index + 179) * width,
      sample(index + 187) * height,
      2 + sample(index + 195) * 4,
      0.9 + sample(index + 203) * 1.8,
      (sample(index + 211) - 0.5) * 2.4,
    )
  }
})

// 細枝と葉を透過背景に描き、近距離の固定された葉群面に使用する。
export const createBroadleafSprayTexture = () => {
  const texture = createTexture(256, 256, (context) => {
    context.clearRect(0, 0, 256, 256)
    context.lineCap = 'round'
    const line = (x: number, y: number, ex: number, ey: number, width: number) => {
      context.strokeStyle = '#77704a'
      context.lineWidth = width
      context.beginPath()
      context.moveTo(x, y)
      context.quadraticCurveTo((x + ex) / 2 + 3, (y + ey) / 2, ex, ey)
      context.stroke()
    }
    const leaf = (x: number, y: number, angle: number, length: number, seed: number) => {
      context.save()
      context.translate(x, y)
      context.rotate(angle)
      const shade = 105 + Math.floor(sample(seed) * 48)
      context.fillStyle = `rgb(${Math.floor(shade * 0.83)}, ${shade}, ${Math.floor(shade * 0.70)})`
      context.beginPath()
      context.moveTo(0, 0)
      context.quadraticCurveTo(length * 0.45, -length * 0.42, length, 0)
      context.quadraticCurveTo(length * 0.48, length * 0.36, 0, 0)
      context.fill()
      context.strokeStyle = 'rgba(173, 180, 115, 0.5)'
      context.lineWidth = 0.8
      context.beginPath()
      context.moveTo(1, 0)
      context.lineTo(length * 0.83, 0)
      context.stroke()
      context.restore()
    }
    line(128, 249, 127, 20, 3)
    for (let branch = 0; branch < 12; branch += 1) {
      const side = branch % 2 ? 1 : -1
      const y = 229 - branch * 16
      const ex = 128 + side * (70 - branch * 2.8 + sample(branch + 803) * 10)
      const ey = y - 34 - sample(branch + 809) * 12
      line(128, y, ex, ey, 1.8)
      for (let n = 0; n < 7; n += 1) {
        const t = 0.16 + n * 0.13
        const x = 128 + (ex - 128) * t, ly = y + (ey - y) * t
        const angle = Math.atan2(ey - y, ex - 128) + (n % 2 ? 1 : -1) * 0.78
        leaf(x, ly, angle, 23 + sample(branch * 7 + n + 817) * 12, branch * 11 + n + 829)
      }
    }
    leaf(127, 30, -Math.PI / 2, 24, 913)
    // 立体の葉と細枝に使う不透明な白い領域。
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, 24, 24)
    context.fillRect(0, 232, 24, 24)
  })
  texture.wrapS = ClampToEdgeWrapping
  texture.wrapT = ClampToEdgeWrapping
  return texture
}

// 固定された枝先の面に使う針葉と小枝の透過テクスチャ。
export const createConiferSprayTexture = () => {
  const texture = createTexture(256, 256, (context) => {
    context.clearRect(0, 0, 256, 256)
    context.lineCap = 'round'
    const stroke = (x: number, y: number, ex: number, ey: number, width: number, color: string) => {
      context.strokeStyle = color
      context.lineWidth = width
      context.beginPath()
      context.moveTo(x, y)
      context.lineTo(ex, ey)
      context.stroke()
    }
    stroke(128, 248, 127, 15, 2.8, '#85794d')
    for (let branch = 0; branch < 14; branch += 1) {
      const side = branch % 2 ? 1 : -1
      const y = 230 - branch * 14
      const ex = 128 + side * (76 - branch * 3.4 + sample(branch + 1501) * 8)
      const ey = y - 30 - sample(branch + 1507) * 13
      const angle = Math.atan2(ey - y, ex - 128)
      stroke(128, y, ex, ey, 2.2, '#78804a')
      for (let needle = 0; needle < 20; needle += 1) {
        const seed = branch * 41 + needle
        const t = 0.10 + Math.floor(needle / 2) / 10 * 0.90
        const x = 128 + (ex - 128) * t, ly = y + (ey - y) * t
        const direction = angle + (needle % 2 ? 1 : -1) * (0.48 + sample(seed + 1511) * 0.45)
        const length = 9 + sample(seed + 1523) * 8
        const green = 105 + Math.floor(sample(seed + 1531) * 48)
        stroke(x, ly, x + Math.cos(direction) * length, ly + Math.sin(direction) * length,
          2.0 + sample(seed + 1543) * 1.1,
          `rgb(${Math.floor(green * 0.70)}, ${green}, ${Math.floor(green * 0.57)})`)
      }
    }
    // 枝の立体部分に使う不透明な白い領域。
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, 24, 24)
    context.fillRect(0, 232, 24, 24)
  })
  texture.wrapS = ClampToEdgeWrapping
  texture.wrapT = ClampToEdgeWrapping
  return texture
}

export const createNeedleTexture = () => createTexture(256, 256, (context, width, height) => {
  context.fillStyle = '#687b50'
  context.fillRect(0, 0, width, height)

  for (let index = 0; index < 38; index += 1) {
    const green = 58 + Math.floor(sample(index + 457) * 50)
    context.fillStyle = `rgba(${28 + Math.floor(green * 0.36)}, ${green}, ${30 + Math.floor(green * 0.25)}, ${0.08 + sample(index + 465) * 0.12})`
    fillWrappedEllipse(
      context,
      width,
      height,
      sample(index + 473) * width,
      sample(index + 481) * height,
      10 + sample(index + 489) * 18,
      5 + sample(index + 497) * 10,
      (sample(index + 505) - 0.5) * 1.6,
    )
  }

  context.lineCap = 'round'
  for (let index = 0; index < 820; index += 1) {
    const green = 80 + Math.floor(sample(index + 513) * 60)
    context.strokeStyle = `rgba(${30 + Math.floor(green * 0.34)}, ${green}, ${30 + Math.floor(green * 0.23)}, ${0.16 + sample(index + 521) * 0.26})`
    context.lineWidth = 0.65 + sample(index + 529) * 0.95
    const x = sample(index + 537) * width
    const y = sample(index + 545) * height
    const length = 2.5 + sample(index + 553) * 7
    const angle = (sample(index + 561) - 0.5) * 1.2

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

export const createDrainageConcreteTexture = () => createTexture(128, 512, (context, width, height) => {
  context.fillStyle = '#a5a49e'
  context.fillRect(0, 0, width, height)
  for (let index = 0; index < 12000; index += 1) {
    const shade = 112 + Math.floor(sample(index + 1301) * 85)
    context.fillStyle = `rgba(${shade}, ${shade}, ${shade - 3}, ${0.08 + sample(index + 1311) * 0.18})`
    const x = sample(index + 1321) * width
    const y = sample(index + 1331) * height
    const size = 0.5 + sample(index + 1341) * 1.5
    context.fillRect(x, y, size, size)
  }
  // 2mごとの目地を弱い陰影で表す。目地間隔は視覚近似。
  context.fillStyle = 'rgba(70, 68, 63, 0.30)'
  context.fillRect(0, 0, width, 2)
  context.fillRect(0, height - 2, width, 2)
  context.fillStyle = 'rgba(218, 216, 205, 0.16)'
  context.fillRect(0, 2, width, 1)
})

export const createStoneWallTexture = () => createTexture(256, 256, (context, width, height) => {
  context.fillStyle = '#a19d91'
  context.fillRect(0, 0, width, height)
  for (let index = 0; index < 9000; index += 1) {
    const shade = 70 + Math.floor(sample(index + 1801) * 95)
    const x = sample(index + 1811) * width
    const y = sample(index + 1821) * height
    const size = 0.5 + sample(index + 1831) * 2.8
    context.fillStyle = `rgba(${shade + 3}, ${shade + 1}, ${shade - 4}, ${0.08 + sample(index + 1841) * 0.19})`
    fillWrappedEllipse(context, width, height, x, y, size * 1.5, size * 0.65, -0.3)
  }
  const edge = context.createLinearGradient(0, 0, 0, height)
  edge.addColorStop(0, 'rgba(36, 35, 31, 0.20)')
  edge.addColorStop(0.1, 'rgba(36, 35, 31, 0)')
  edge.addColorStop(0.88, 'rgba(36, 35, 31, 0)')
  edge.addColorStop(1, 'rgba(36, 35, 31, 0.28)')
  context.fillStyle = edge
  context.fillRect(0, 0, width, height)
})
