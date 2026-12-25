export type IncrementalSteps<T> = Generator<void, T, undefined>

export function* copyFloat32Steps(values: readonly number[]): Generator<void, Float32Array, undefined> {
  const result = new Float32Array(values.length)
  for (let index = 0; index < values.length; index++) {
    result[index] = values[index]
    if ((index + 1) % 8192 === 0) yield
  }
  return result
}

export function* copyUint32Steps(values: readonly number[]): Generator<void, Uint32Array, undefined> {
  const result = new Uint32Array(values.length)
  for (let index = 0; index < values.length; index++) {
    result[index] = values[index]
    if ((index + 1) % 8192 === 0) yield
  }
  return result
}

export const finishIncrementalBuild = <T>(steps: IncrementalSteps<T>): T => {
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

export const runIncrementalBuild = async <T>(
  steps: IncrementalSteps<T>,
  options: { maxSliceMs?: number; signal?: AbortSignal; onSliceComplete?: (durationMs: number) => void;
    onStepComplete?: (durationMs: number, stepIndex: number) => void } = {},
): Promise<T> => {
  const maxSliceMs = options.maxSliceMs ?? 4
  if (!Number.isFinite(maxSliceMs) || maxSliceMs <= 0) throw new Error('生成処理の時間枠が不正です')
  const now = () => typeof performance === 'undefined' ? Date.now() : performance.now()
  let sliceStarted = now()
  let stepIndex = 0
  const nextStep = () => {
    const started = now()
    const step = steps.next()
    options.onStepComplete?.(now() - started, stepIndex++)
    return step
  }
  let step = nextStep()
  while (!step.done) {
    if (options.signal?.aborted) throw new Error('生成処理を中止しました')
    step = nextStep()
    if (!step.done && now() - sliceStarted >= maxSliceMs) {
      options.onSliceComplete?.(now() - sliceStarted)
      await new Promise<void>(resolve => setTimeout(resolve, 0))
      sliceStarted = now()
    }
  }
  options.onSliceComplete?.(now() - sliceStarted)
  return step.value
}
