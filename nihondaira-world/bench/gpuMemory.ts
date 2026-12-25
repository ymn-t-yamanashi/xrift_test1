// WebGL に要求した領域の推定値。ドライバー内部領域と XR 合成器は含まない。
export const trackGpuMemory = (gl: WebGL2RenderingContext, getPeakContext?: () => unknown) => {
  const buffers = new Map<WebGLBuffer, number>(), textures = new Map<WebGLTexture, Map<string, number>>()
  const renderbuffers = new Map<WebGLRenderbuffer, number>(), restores: (() => void)[] = []
  let peak = 0, peakContext: unknown = null
  const bytes = () => ({
    buffers: [...buffers.values()].reduce((a, b) => a + b, 0),
    textures: [...textures.values()].reduce((a, m) => a + [...m.values()].reduce((x, y) => x + y, 0), 0),
    renderbuffers: [...renderbuffers.values()].reduce((a, b) => a + b, 0),
  })
  const sample = () => {
    const v = bytes(), total = v.buffers + v.textures + v.renderbuffers
    if (total > peak) { peak = total; peakContext = getPeakContext?.() ?? null }
  }
  const wrap = (name: keyof WebGL2RenderingContext, handler: (args: any[], result: any) => void) => {
    const original = gl[name] as (...args: any[]) => any
    if (typeof original !== 'function') return
    ;(gl as any)[name] = (...args: any[]) => { const result = original.apply(gl, args); handler(args, result); return result }
    restores.push(() => { (gl as any)[name] = original })
  }
  const formatBytes = (format: number, type?: number) => {
    const sized: Record<number, number> = {
      [gl.R8]: 1, [gl.RG8]: 2, [gl.RGB8]: 3, [gl.RGBA8]: 4, [gl.SRGB8_ALPHA8]: 4,
      [gl.R16F]: 2, [gl.RG16F]: 4, [gl.RGB16F]: 6, [gl.RGBA16F]: 8,
      [gl.R32F]: 4, [gl.RG32F]: 8, [gl.RGB32F]: 12, [gl.RGBA32F]: 16,
      [gl.DEPTH_COMPONENT16]: 2, [gl.DEPTH_COMPONENT24]: 4, [gl.DEPTH_COMPONENT32F]: 4,
      [gl.DEPTH24_STENCIL8]: 4, [gl.DEPTH32F_STENCIL8]: 8, [gl.STENCIL_INDEX8]: 1,
    }
    if (sized[format]) return sized[format]
    const channels = format === gl.RED || format === gl.DEPTH_COMPONENT ? 1 : format === gl.RG ? 2
      : format === gl.RGB ? 3 : 4
    const component = type === gl.FLOAT || type === gl.UNSIGNED_INT ? 4
      : type === gl.HALF_FLOAT || type === gl.UNSIGNED_SHORT ? 2 : 1
    return channels * component
  }
  const boundTexture = (target: number) => gl.getParameter(target >= gl.TEXTURE_CUBE_MAP_POSITIVE_X
    && target <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z ? gl.TEXTURE_BINDING_CUBE_MAP
    : target === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : target === gl.TEXTURE_3D
      ? gl.TEXTURE_BINDING_3D : gl.TEXTURE_BINDING_2D) as WebGLTexture | null
  const setTexture = (target: number, level: number, size: number) => {
    const texture = boundTexture(target)
    if (!texture) return
    let levels = textures.get(texture)
    if (!levels) textures.set(texture, levels = new Map())
    levels.set(target + ':' + level, size); sample()
  }
  wrap('bufferData', ([target, data, , offset = 0, length]) => {
    const binding = target === gl.ARRAY_BUFFER ? gl.ARRAY_BUFFER_BINDING
      : target === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING
        : target === gl.UNIFORM_BUFFER ? gl.UNIFORM_BUFFER_BINDING : null
    if (binding === null) return
    const buffer = gl.getParameter(binding) as WebGLBuffer | null
    if (!buffer) return
    const bytesPerElement = data?.BYTES_PER_ELEMENT ?? 1
    const size = typeof data === 'number' ? data : data?.byteLength ?? 0
    buffers.set(buffer, length === undefined || length === 0 ? Math.max(0, size - offset * bytesPerElement) : length * bytesPerElement)
    sample()
  })
  wrap('deleteBuffer', ([buffer]) => { buffers.delete(buffer) })
  wrap('texImage2D', (args) => {
    const [target, level, format] = args
    const sized = args.length >= 9
    const source = sized ? null : args[5]
    const width = sized ? args[3] : source?.videoWidth ?? source?.naturalWidth ?? source?.width ?? 0
    const height = sized ? args[4] : source?.videoHeight ?? source?.naturalHeight ?? source?.height ?? 0
    setTexture(target, level, width * height * formatBytes(format, sized ? args[7] : args[4]))
  })
  wrap('texStorage2D', ([target, levels, format, width, height]) => {
    const faces = target === gl.TEXTURE_CUBE_MAP ? Array.from({ length: 6 }, (_, i) => gl.TEXTURE_CUBE_MAP_POSITIVE_X + i) : [target]
    for (const face of faces) for (let level = 0; level < levels; level++)
      setTexture(face, level, Math.max(1, width >> level) * Math.max(1, height >> level) * formatBytes(format))
  })
  wrap('generateMipmap', ([target]) => {
    const texture = boundTexture(target), levels = texture && textures.get(texture)
    if (!levels) return
    const faces = target === gl.TEXTURE_CUBE_MAP ? Array.from({ length: 6 }, (_, i) => gl.TEXTURE_CUBE_MAP_POSITIVE_X + i) : [target]
    for (const face of faces) {
      const base = levels.get(face + ':0') ?? 0
      // 不変ストレージでは既に全レベルを計上している。
      if (!base || levels.has(face + ':1')) continue
      let size = base, level = 1
      while (size > 4 && level < 16) { size = Math.max(4, Math.floor(size / 4)); levels.set(face + ':' + level++, size) }
    }
    sample()
  })
  wrap('deleteTexture', ([texture]) => { textures.delete(texture) })
  const renderbuffer = (samples: number, format: number, width: number, height: number) => {
    const buffer = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null
    if (buffer) { renderbuffers.set(buffer, Math.max(1, samples) * width * height * formatBytes(format)); sample() }
  }
  wrap('renderbufferStorage', ([, format, width, height]) => renderbuffer(1, format, width, height))
  wrap('renderbufferStorageMultisample', ([, samples, format, width, height]) => renderbuffer(samples, format, width, height))
  wrap('deleteRenderbuffer', ([buffer]) => { renderbuffers.delete(buffer) })
  return {
    snapshot: () => ({ ...bytes(), peak, peakContext, framebufferEstimate: gl.drawingBufferWidth * gl.drawingBufferHeight * 8,
      scope: 'WebGLバッファ・テクスチャ・レンダーバッファの要求量。既定画面とXR合成器は別。' }),
    dispose: () => { for (const restore of restores.reverse()) restore() },
  }
}
