// 初回の画像・バッファ転送やシェーダー処理の時間を描画診断時だけ記録する。
export const createGlSubmitTrace = (gl: WebGLRenderingContext | WebGL2RenderingContext) => {
  const restores: Array<() => void> = []
  let events: Array<{ operation: string; milliseconds: number }> = []
  const names = ['bufferData', 'bufferSubData', 'texImage2D', 'texStorage2D', 'texSubImage2D',
    'compileShader', 'linkProgram', 'getProgramParameter', 'getShaderParameter'] as const
  for (const name of names) {
    const original = (gl as any)[name]
    if (typeof original !== 'function') continue
    ;(gl as any)[name] = function (...args: unknown[]) {
      const start = performance.now()
      const result = original.apply(gl, args)
      const milliseconds = performance.now() - start
      if (milliseconds >= 0.1 && events.length < 30) events.push({ operation: name, milliseconds })
      return result
    }
    restores.push(() => { (gl as any)[name] = original })
  }
  return {
    finish: () => { const result = events; events = []; return result },
    dispose: () => { for (const restore of restores.reverse()) restore() },
  }
}
