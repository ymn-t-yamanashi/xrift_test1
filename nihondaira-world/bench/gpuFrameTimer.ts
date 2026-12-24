// GPU時間は拡張が使える場合だけ非同期で取得する。
type TimerExtension = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

export const createGpuFrameTimer = (gl: WebGL2RenderingContext) => {
  const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
  const pending: WebGLQuery[] = []
  let active: WebGLQuery | null = null
  return {
    supported: !!extension,
    begin() {
      if (!extension || active || pending.length >= 8) return
      active = gl.createQuery()
      if (active) gl.beginQuery(extension.TIME_ELAPSED_EXT, active)
    },
    end() {
      if (!extension || !active) return
      gl.endQuery(extension.TIME_ELAPSED_EXT)
      pending.push(active)
      active = null
    },
    poll() {
      if (!extension || pending.length === 0) return []
      const values: number[] = []
      if (gl.getParameter(extension.GPU_DISJOINT_EXT)) {
        for (const query of pending) gl.deleteQuery(query)
        pending.length = 0
        return values
      }
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const query = pending.shift()!
        values.push(Number(gl.getQueryParameter(query, gl.QUERY_RESULT)) / 1e6)
        gl.deleteQuery(query)
      }
      return values
    },
    dispose() {
      if (extension && active) gl.endQuery(extension.TIME_ELAPSED_EXT)
      if (active) gl.deleteQuery(active)
      for (const query of pending) gl.deleteQuery(query)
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
