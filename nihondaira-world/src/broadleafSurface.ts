import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three'

export const BROADLEAF_SURFACE_SIZE = 256
// 樹冠の小さな立体葉は、不透明な葉色の一点を参照する。
export const BROADLEAF_LEAF_UV = 0.5

const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const wrap = (n: number, size: number) => ((n % size) + size) % size

// 葉を枝先のまとまりに配置する。端を越えた葉は反対側へ描く。
export const createBroadleafSurfacePixels = () => {
  const size = BROADLEAF_SURFACE_SIZE, data = new Uint8Array(size * size * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 100; data[i + 1] = 123; data[i + 2] = 87
  }
  const leaf = (cx: number, cy: number, angle: number, length: number, width: number, shade: number) => {
    const cos = Math.cos(angle), sin = Math.sin(angle), radius = Math.ceil(length + width)
    for (let py = Math.floor(cy) - radius; py <= Math.ceil(cy) + radius; py++) {
      for (let px = Math.floor(cx) - radius; px <= Math.ceil(cx) + radius; px++) {
        const dx = px + 0.5 - cx, dy = py + 0.5 - cy
        const along = (dx * cos + dy * sin) / length
        if (Math.abs(along) >= 1) continue
        const across = (-dx * sin + dy * cos) / width
        const profile = Math.pow(1 - along * along, 0.85)
        const coverage = Math.max(0, Math.min(1, (profile - Math.abs(across)) * width + 0.5))
        if (coverage === 0) continue
        const vein = Math.max(0, 1 - Math.abs(across) * width * 1.6) * 8
        const light = shade + along * 5 - Math.abs(across) * 5 + vein
        const rgb = [light * 0.94, light * 1.12, light * 0.80]
        const i = (wrap(py, size) * size + wrap(px, size)) * 4
        const oldAlpha = data[i + 3] / 255, alpha = coverage + oldAlpha * (1 - coverage)
        for (let c = 0; c < 3; c++) {
          data[i + c] = Math.round((rgb[c] * coverage + data[i + c] * oldAlpha * (1 - coverage)) / alpha)
        }
        data[i + 3] = Math.round(alpha * 255)
      }
    }
  }
  for (let i = 0; i < 2200; i++) {
    leaf(hash(i * 7 + 1) * size, hash(i * 7 + 2) * size, hash(i * 7 + 3) * Math.PI * 2,
      3.5 + hash(i * 7 + 4) * 2.4, 1.5 + hash(i * 7 + 5) * 1.4, 92 + hash(i * 7 + 6) * 24)
  }
  for (let cluster = 0; cluster < 110; cluster++) {
    const x = hash(cluster * 13 + 19001) * size, y = hash(cluster * 13 + 19002) * size
    const direction = hash(cluster * 13 + 19003) * Math.PI * 2
    for (let shoot = 0; shoot < 4; shoot++) {
      const angle = direction + (shoot - 1.5) * 0.68
      for (let n = 0; n < 5; n++) {
        const seed = cluster * 100 + shoot * 10 + n + 21000
        const t = 3 + n * 2.6
        const heading = angle + (n % 2 ? 1 : -1) * (0.65 + hash(seed) * 0.32)
        const length = 3.5 + hash(seed + 1) * 2.2
        const cx = x + Math.cos(angle) * t + Math.cos(heading) * length * 0.65
        const cy = y + Math.sin(angle) * t + Math.sin(heading) * length * 0.65
        leaf(cx, cy, heading, length, 1.5 + hash(seed + 2) * 1.3, 112 + hash(seed + 3) * 32)
      }
    }
  }
  // 立体葉の UV が参照する小さな不透明領域。
  for (let y = size / 2 - 2; y < size / 2 + 2; y++) for (let x = size / 2 - 2; x < size / 2 + 2; x++) {
    data.set([116, 139, 94, 255], (y * size + x) * 4)
  }
  return data
}

export const createBroadleafSurfaceTexture = () => {
  const texture = new DataTexture(createBroadleafSurfacePixels(), BROADLEAF_SURFACE_SIZE, BROADLEAF_SURFACE_SIZE, RGBAFormat)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

// 低木の頂点色を保ったまま、葉群に細かな葉と透けを加える。
export const createThicketSurfaceTexture = () => {
  const pixels = createBroadleafSurfacePixels()
  for (let i = 0; i < pixels.length; i += 4) {
    const shade = Math.min(255, Math.round(224 + (pixels[i + 1] - 105) * 0.8))
    pixels[i] = pixels[i + 1] = pixels[i + 2] = shade
  }
  const size = BROADLEAF_SURFACE_SIZE
  for (let y = size / 2 - 2; y < size / 2 + 2; y++) for (let x = size / 2 - 2; x < size / 2 + 2; x++) {
    pixels.set([255, 255, 255, 255], (y * size + x) * 4)
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}
