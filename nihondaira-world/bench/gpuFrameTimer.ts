// GPU時間は拡張が使える場合だけ非同期で取得する。
type TimerExtension = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }
type TimedQuery = { query: WebGLQuery; frame: number | null }
type GpuFrameSample = { frame: number | null; milliseconds: number }

export const createGpuFrameTimer = (gl: WebGL2RenderingContext) => {
  const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
  const pending: TimedQuery[] = []
  let active: TimedQuery | null = null
  let skipped = 0
  let disjoint = 0
  return {
    supported: !!extension,
    begin(frame: number | null = null) {
      if (!extension || active) return
      if (pending.length >= 8) { skipped += 1; return }
      const query = gl.createQuery()
      if (query) {
        active = { query, frame }
        gl.beginQuery(extension.TIME_ELAPSED_EXT, query)
      } else skipped += 1
    },
    end() {
      if (!extension || !active) return
      gl.endQuery(extension.TIME_ELAPSED_EXT)
      pending.push(active)
      active = null
    },
    pollFrames(): GpuFrameSample[] {
      if (!extension || pending.length === 0) return []
      const values: GpuFrameSample[] = []
      if (gl.getParameter(extension.GPU_DISJOINT_EXT)) {
        disjoint += pending.length
        for (const item of pending) gl.deleteQuery(item.query)
        pending.length = 0
        return values
      }
      while (pending.length && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const item = pending.shift()!
        values.push({ frame: item.frame, milliseconds: Number(gl.getQueryParameter(item.query, gl.QUERY_RESULT)) / 1e6 })
        gl.deleteQuery(item.query)
      }
      return values
    },
    poll() { return this.pollFrames().map(sample => sample.milliseconds) },
    status() { return { pending: pending.length, skipped, disjoint } },
    dispose() {
      if (extension && active) gl.endQuery(extension.TIME_ELAPSED_EXT)
      if (active) gl.deleteQuery(active.query)
      for (const item of pending) gl.deleteQuery(item.query)
      active = null
      pending.length = 0
    },
  }
}

export const getWebGlRenderer = (gl: WebGL2RenderingContext) => {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
}

export const isHardwareRenderer = (renderer: string) =>
  !/swiftshader|llvmpipe|softpipe|software|swrast|basic render/i.test(renderer)
  && /Apple M\d|NVIDIA|GeForce|Quadro|AMD|Radeon|Intel (?:Arc|Iris|UHD|HD Graphics)|Qualcomm|Adreno|Mali|PowerVR/i.test(renderer)
