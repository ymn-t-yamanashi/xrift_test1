import { BufferGeometry, DataTexture, DoubleSide, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter,
  MeshBasicMaterial, RGBAFormat, SRGBColorSpace, Vector3, type Material, type Texture } from 'three'

const TILE = 128, PAD = 4, SAMPLE = 2
const cameras = new WeakMap<Material, Vector3>()
const srgb = (v: number) => {
  const x = Math.max(0, Math.min(1, v))
  return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055))
}
const hash = (x: number, y: number, seed: number) => {
  let n = Math.imul(x + seed * 17, 0x45d9f3b) ^ Math.imul(y + seed * 31, 0x27d4eb2d)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const grain = (x: number, y: number, scale: number, seed: number) => {
  const px = x / scale, py = y / scale, ix = Math.floor(px), iy = Math.floor(py)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const u = smooth(px - ix), v = smooth(py - iy)
  return (hash(ix, iy, seed) * (1 - u) + hash(ix + 1, iy, seed) * u) * (1 - v)
    + (hash(ix, iy + 1, seed) * (1 - u) + hash(ix + 1, iy + 1, seed) * u) * v
}

export type BillboardMask = { data: Uint8Array | Uint8ClampedArray; width: number; height: number; flipY: boolean; threshold: number }

// ワールド内で生成した葉面の透過情報を投影に使用する。
export const readBillboardMask = (texture: Texture, threshold: number): BillboardMask => {
  const image = texture.image as { data?: Uint8Array; width: number; height: number; getContext?: (kind: '2d') => CanvasRenderingContext2D | null }
  const data = image.data ?? image.getContext?.('2d')?.getImageData(0, 0, image.width, image.height).data
  if (!data || data.length !== image.width * image.height * 4) throw new Error('葉面画像を読み込めません')
  return { data, width: image.width, height: image.height, flipY: texture.flipY, threshold }
}

// 元の樹木形状を四方向から投影し、許諾を要する画像を使わず遠景画像を生成する。
export const bakeTreeBillboard = (sources: readonly { geometry: BufferGeometry; tint?: readonly [number, number, number]; mask?: BillboardMask }[]) => {
  if (!sources.length) throw new RangeError('樹木形状が必要です')
  const elevation = Math.PI / 24, ce = Math.cos(elevation), se = Math.sin(elevation)
  type Vertex = { x: number; y: number; z: number; r: number; g: number; b: number; u: number; v: number; mask?: BillboardMask }
  const views: Vertex[][] = []
  let extent = 0, bottom = Infinity, top = -Infinity
  for (let view = 0; view < 4; view++) {
    const angle = view * Math.PI / 2 + 0.23, c = Math.cos(angle), s = Math.sin(angle)
    const triangles: Vertex[] = []
    for (const { geometry, tint = [1, 1, 1], mask } of sources) {
      const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), color = geometry.getAttribute('color')
      const uv = geometry.getAttribute('uv'), index = geometry.index, count = index?.count ?? p.count
      if (count % 3) throw new Error('三角形の樹木形状が必要です')
      for (let i = 0; i < count; i++) {
        const j = index ? index.getX(i) : i, x = p.getX(j), y = p.getY(j), z = p.getZ(j)
        const xx = c * x + s * z, zz = -s * x + c * z
        const yy = ce * y - se * zz, depth = se * y + ce * zz
        // 面の法線による陰影を画像へ記録し、カメラの回転で明るさが変わらないようにする。
        const ny = n ? n.getY(j) : 0.5, nx = n ? n.getX(j) : 0, nz = n ? n.getZ(j) : 0
        const shade = Math.max(0.48, Math.min(1.08, 0.76 + 0.21 * ny + 0.06 * nx + 0.04 * nz))
        triangles.push({ x: xx, y: yy, z: depth, u: uv?.getX(j) ?? 0.5, v: uv?.getY(j) ?? 0.5, mask,
          r: (color ? color.getX(j) : 1) * tint[0] * shade,
          g: (color ? color.getY(j) : 1) * tint[1] * shade,
          b: (color ? color.getZ(j) : 1) * tint[2] * shade })
        extent = Math.max(extent, Math.abs(xx)); bottom = Math.min(bottom, yy); top = Math.max(top, yy)
      }
    }
    views.push(triangles)
  }
  if (!(extent > 0 && top > bottom)) throw new Error('樹木形状の寸法が不正です')
  // 画像内と区画境界に余白を持たせる。
  extent *= 1.035
  const margin = (top - bottom) * 0.025
  bottom -= margin; top += margin
  const size = TILE * SAMPLE, pixels = new Uint8Array(TILE * 2 * TILE * 2 * 4)
  for (let view = 0; view < 4; view++) {
    const depth = new Float32Array(size * size).fill(-Infinity)
    const rgb = new Float32Array(size * size * 3), vertices = views[view]
    const project = (v: Vertex) => ({ ...v,
      x: (v.x / (2 * extent) + 0.5) * (size - PAD * SAMPLE * 2) + PAD * SAMPLE,
      y: (v.y - bottom) / (top - bottom) * (size - PAD * SAMPLE * 2) + PAD * SAMPLE })
    for (let i = 0; i < vertices.length; i += 3) {
      const a = project(vertices[i]), b = project(vertices[i + 1]), c = project(vertices[i + 2])
      const area = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y)
      if (Math.abs(area) < 1e-8) continue
      const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))), maxX = Math.min(size - 1, Math.ceil(Math.max(a.x, b.x, c.x)))
      const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))), maxY = Math.min(size - 1, Math.ceil(Math.max(a.y, b.y, c.y)))
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
        const u = ((b.y - c.y) * (x + 0.5 - c.x) + (c.x - b.x) * (y + 0.5 - c.y)) / area
        const v = ((c.y - a.y) * (x + 0.5 - c.x) + (a.x - c.x) * (y + 0.5 - c.y)) / area, w = 1 - u - v
        if (u < 0 || v < 0 || w < 0) continue
        const z = u * a.z + v * b.z + w * c.z, k = y * size + x
        if (z <= depth[k]) continue
        if (a.mask) {
          const mask = a.mask
          const tu = u * a.u + v * b.u + w * c.u, tv = u * a.v + v * b.v + w * c.v
          const tx = Math.min(mask.width - 1, Math.max(0, Math.floor(tu * mask.width)))
          const ty = Math.min(mask.height - 1, Math.max(0, Math.floor((mask.flipY ? 1 - tv : tv) * mask.height)))
          if (mask.data[(ty * mask.width + tx) * 4 + 3] < mask.threshold * 255) continue
        }
        depth[k] = z
        rgb[k * 3] = u * a.r + v * b.r + w * c.r
        rgb[k * 3 + 1] = u * a.g + v * b.g + w * c.g
        rgb[k * 3 + 2] = u * a.b + v * b.b + w * c.b
      }
    }
    const tile = new Uint8Array(TILE * TILE * 4)
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      let r = 0, g = 0, b = 0, count = 0
      for (let sy = 0; sy < SAMPLE; sy++) for (let sx = 0; sx < SAMPLE; sx++) {
        const k = (y * SAMPLE + sy) * size + x * SAMPLE + sx
        if (depth[k] === -Infinity) continue
        r += rgb[k * 3]; g += rgb[k * 3 + 1]; b += rgb[k * 3 + 2]; count++
      }
      if (!count) continue
      const detail = 0.86 + grain(x, y, 5, view + 1) * 0.15 + grain(x, y, 1.5, view + 9) * 0.13
      const k = (y * TILE + x) * 4
      tile[k] = srgb(r / count * detail); tile[k + 1] = srgb(g / count * detail)
      tile[k + 2] = srgb(b / count * detail); tile[k + 3] = Math.round(count / (SAMPLE * SAMPLE) * 255)
    }
    // 透明境界にも近傍色を延ばし、縮小時の黒い縁を防ぐ。
    let filled = tile.slice()
    for (let pass = 0; pass < PAD; pass++) {
      const next = filled.slice()
      for (let y = 1; y < TILE - 1; y++) for (let x = 1; x < TILE - 1; x++) {
        const k = (y * TILE + x) * 4
        if (filled[k] || filled[k + 1] || filled[k + 2]) continue
        for (const d of [-TILE, TILE, -1, 1]) {
          const j = k + d * 4
          if (filled[j] || filled[j + 1] || filled[j + 2]) {
            next[k] = filled[j]; next[k + 1] = filled[j + 1]; next[k + 2] = filled[j + 2]; break
          }
        }
      }
      filled = next
    }
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const src = (y * TILE + x) * 4, dst = ((y + Math.floor(view / 2) * TILE) * TILE * 2 + x + (view % 2) * TILE) * 4
      pixels[dst] = filled[src]; pixels[dst + 1] = filled[src + 1]; pixels[dst + 2] = filled[src + 2]; pixels[dst + 3] = tile[src + 3]
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([
    -extent, bottom, 0, extent, bottom, 0, extent, top, 0, -extent, top, 0,
  ], 3))
  geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
  geometry.setAttribute('treeBillboardInfo', new Float32BufferAttribute(
    Array.from({ length: 4 }, () => [(bottom + top) / 2, 2 * extent / (top - bottom)]).flat(), 2))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.computeVertexNormals(); geometry.computeBoundingSphere()
  const texture = new DataTexture(pixels, TILE * 2, TILE * 2, RGBAFormat)
  texture.colorSpace = SRGBColorSpace; texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true; texture.needsUpdate = true
  return { geometry, texture }
}

// 影でも主カメラと同じ向きの板を使用する。
export const configureTreeBillboard = (material: Material, camera: Vector3) => {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer)
    shader.uniforms.uTreeBillboardCamera = { value: camera }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTreeBillboardCamera;\nattribute vec2 treeBillboardInfo;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        #if defined( USE_MAP ) && defined( USE_INSTANCING )
          float treeView = floor(fract(sin(dot(instanceMatrix[3].xz, vec2(0.173, 0.317))) * 43758.5453) * 4.0);
          vec2 treeTile = vec2(mod(treeView, 2.0), floor(treeView / 2.0));
          vMapUv = (vMapUv * ${(TILE - 2 * PAD) / TILE} + vec2(${PAD / TILE}) + treeTile) * 0.5;
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          mat4 treeWorld = modelMatrix * instanceMatrix;
          vec3 treeOrigin = treeWorld[3].xyz;
          vec3 treeUp = normalize(treeWorld[1].xyz);
          float treeHeight = length(treeWorld[1].xyz);
          vec3 treeCenter = treeOrigin + treeUp * treeBillboardInfo.x * treeHeight;
          vec3 treeViewDirection = normalize(uTreeBillboardCamera - treeCenter + vec3(0.00001));
          vec3 treeRight = cross(treeUp, treeViewDirection);
          if (dot(treeRight, treeRight) < 0.0001) treeRight = normalize(treeWorld[0].xyz);
          else treeRight = normalize(treeRight);
          // 真上から見たときも板が消えないよう、中心を保って滑らかに傾ける。
          float treeTilt = smoothstep(0.45, 0.90, abs(dot(treeViewDirection, treeUp)));
          vec3 treeFaceUp = normalize(cross(treeViewDirection, treeRight));
          if (dot(treeFaceUp, treeUp) < 0.0 && treeTilt < 0.999) treeFaceUp = -treeFaceUp;
          vec3 treeVertical = normalize(mix(treeUp, treeFaceUp, treeTilt));
          float treeAspect = mix(1.0, treeBillboardInfo.y, treeTilt);
          vec3 treeVertex = treeCenter + treeRight * position.x * length(treeWorld[0].xyz)
            + treeVertical * (position.y - treeBillboardInfo.x) * treeHeight * treeAspect;
          transformed = (inverse(treeWorld) * vec4(treeVertex, 1.0)).xyz;
        #endif`)
  }
  material.customProgramCacheKey = () => previousKey + '-tree-billboard'
  cameras.set(material, camera)
  return material
}

export const getTreeBillboardCamera = (material: Material) => cameras.get(material)
export const createTreeBillboardMaterial = (texture: DataTexture, camera: Vector3, untintBark = false) => {
  const material = new MeshBasicMaterial({ map: texture, side: DoubleSide, alphaTest: 0.35 })
  if (untintBark) material.onBeforeCompile = shader => {
    // 葉色の個体差を幹の褐色に重ねない。
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      #if defined( USE_COLOR ) && defined( USE_MAP )
        float barkRatio = sampledDiffuseColor.r / max(sampledDiffuseColor.g, 0.0001);
        float barkMask = smoothstep(1.12, 1.4, barkRatio);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * sampledDiffuseColor.rgb, barkMask);
      #endif`)
  }
  return configureTreeBillboard(material, camera)
}

// 幹と樹冠の遠景形状を同じ頂点色材質で描画できるようにまとめる。
export const mergeColoredTreeGeometry = (sources: readonly { geometry: BufferGeometry; tint?: readonly [number, number, number] }[]) => {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = []
  for (const { geometry, tint = [1, 1, 1] } of sources) {
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
    const uv = geometry.getAttribute('uv'), c = geometry.getAttribute('color'), index = geometry.index
    for (let i = 0; i < (index?.count ?? p.count); i++) {
      const j = index ? index.getX(i) : i
      positions.push(p.getX(j), p.getY(j), p.getZ(j))
      normals.push(n?.getX(j) ?? 0, n?.getY(j) ?? 1, n?.getZ(j) ?? 0)
      uvs.push(uv?.getX(j) ?? 0.5, uv?.getY(j) ?? 0.5)
      colors.push((c?.getX(j) ?? 1) * tint[0], (c?.getY(j) ?? 1) * tint[1], (c?.getZ(j) ?? 1) * tint[2])
    }
  }
  const result = new BufferGeometry()
  result.setAttribute('position', new Float32BufferAttribute(positions, 3))
  result.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  result.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  result.setAttribute('color', new Float32BufferAttribute(colors, 3))
  result.computeBoundingSphere()
  return result
}
