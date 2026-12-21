// 亜鉛めっきの粒と、継ぎ目・下端に偏る薄い酸化を独立生成する。
export const GUARDRAIL_SURFACE_PERIOD_METERS = 32
export const GUARDRAIL_SURFACE_WIDTH = 2048
export const GUARDRAIL_SURFACE_HEIGHT = 64

const hash = (x: number, y: number, seed: number) => {
  let n = Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d) ^ seed
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}
const wrap = (n: number, period: number) => ((n % period) + period) % period
const smooth = (n: number) => n * n * (3 - 2 * n)
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const noise = (x: number, y: number, period: number, seed: number) => {
  const ix = Math.floor(x), iy = Math.floor(y), u = smooth(x - ix), v = smooth(y - iy)
  const at = (dx: number, dy: number) => hash(wrap(ix + dx, period), iy + dy, seed)
  return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v)
}

// 継ぎ目の一部にだけ酸化を置く。位置・強さは景観用の推定値。
export const getGuardrailOxidation = (distance: number, height: number) => {
  const s = wrap(distance, GUARDRAIL_SURFACE_PERIOD_METERS)
  const joint = Math.round(s / 4), jointIndex = wrap(joint, 8)
  const dx = s - joint * 4
  const strength = hash(jointIndex, 0, 901) > 0.44 ? 0.55 + hash(jointIndex, 0, 907) * 0.4 : 0.08
  const grain = noise(s * 16, height * 13, 512, 919)
  const streak = Math.exp(-Math.abs(dx) / (0.065 + 0.20 * hash(jointIndex, 0, 929)))
    * clamp((1 - height) * 1.4) * strength
  const edge = Math.pow(clamp(1 - height / 0.12), 2) * clamp((noise(s * 2, 0, 64, 937) - 0.57) * 1.3)
  return clamp((streak + edge) * (0.55 + 0.45 * grain))
}

// 結晶境界の向きと濃淡を周期的なセルで作る。
const zincSpangle = (s: number, h: number) => {
  const x = s * 32, y = h * 11, ix = Math.floor(x), iy = Math.floor(y)
  let best = Infinity, shade = 0
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = wrap(ix + dx, 1024), cy = iy + dy
    const px = ix + dx + hash(cx, cy, 101), py = iy + dy + hash(cx, cy, 103)
    const d = (x - px) ** 2 + (y - py) ** 2
    if (d < best) { best = d; shade = hash(cx, cy, 107) - 0.5 }
  }
  return shade
}

export const createGuardrailSurfacePixels = () => {
  const width = GUARDRAIL_SURFACE_WIDTH, height = GUARDRAIL_SURFACE_HEIGHT
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const s = (x + 0.5) / width * GUARDRAIL_SURFACE_PERIOD_METERS, h = (y + 0.5) / height
    const zinc = zincSpangle(s, h) * 9 + (noise(s * 2, h * 3, 64, 211) - 0.5) * 10 + (hash(x, y, 223) - 0.5) * 3
    const rust = getGuardrailOxidation(s, h)
    const i = (y * width + x) * 4
    pixels[i] = mix(197 + zinc, 129 + zinc, rust)
    pixels[i + 1] = mix(202 + zinc, 81 + zinc, rust)
    pixels[i + 2] = mix(199 + zinc, 48 + zinc, rust)
    pixels[i + 3] = 255
  }
  return pixels
}

export const GUARDRAIL_POST_TEXTURE_WIDTH = 128
export const GUARDRAIL_POST_TEXTURE_HEIGHT = 256

// 支柱の地際は埋込み位置を基準に、湿りと薄い酸化を加える。
export const createGuardrailPostPixels = () => {
  const width = GUARDRAIL_POST_TEXTURE_WIDTH, height = GUARDRAIL_POST_TEXTURE_HEIGHT
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width, v = (y + 0.5) / height
    const variation = noise(u * 12, v * 22, 12, 311)
    const grain = (noise(u * 48, v * 73, 48, 313) - 0.5) * 10 + (variation - 0.5) * 9
    const damp = clamp((0.48 + (variation - 0.5) * 0.12 - v) * 10)
    const rust = damp * clamp((noise(u * 8, v * 12, 8, 317) - 0.34) * 1.5) * 0.7
    const i = (y * width + x) * 4
    pixels[i] = mix(173 + grain - damp * 12, 122 + grain, rust)
    pixels[i + 1] = mix(180 + grain - damp * 14, 81 + grain, rust)
    pixels[i + 2] = mix(176 + grain - damp * 16, 50 + grain, rust)
    pixels[i + 3] = 255
  }
  return pixels
}
