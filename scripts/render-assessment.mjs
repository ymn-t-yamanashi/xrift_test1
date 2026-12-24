// ヘッドレスの測定範囲だけを判定する。実表示やXR両眼の合格は証明しない。
export const assessNativeRender = (results, { quick, hardware }) => {
  if (quick || !hardware || !Array.isArray(results) || !results.length) return 'hold'
  const metrics = results.map(result => result.metrics)
  if (metrics.some(m => !m || m.frames < 100 || m.gpuSamples < Math.max(10, Math.floor(m.frames / 30 * 0.8))
    || ![m.frames, m.gpuSamples, m.frameMaxMs, m.overBudgetFraction, m.fpsFromMean, m.gpuMaxMs].every(Number.isFinite))) return 'hold'
  const budget = 1000 / 120
  return metrics.every(m => m.frameMaxMs <= budget && m.overBudgetFraction === 0
    && m.fpsFromMean >= 120 && m.gpuMaxMs <= budget) ? 'pass' : 'fail'
}
