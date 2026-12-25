export type FrameCounters = {
  submit: number; calls: number; triangles: number; geometries: number; textures: number
}

export const FRAME_BUDGET_MS = 1000 / 240
const CHUNK_SIZE = 16384

// 間隔は全件保持し、その他の値は逐次集計する。
export class FrameSamples {
  private chunks: Float64Array[] = []
  private sums: FrameCounters = { submit: 0, calls: 0, triangles: 0, geometries: 0, textures: 0 }
  private intervalSum = 0
  private overBudget = 0
  length = 0

  push(interval: number, counters: FrameCounters) {
    const offset = this.length % CHUNK_SIZE
    if (offset === 0) this.chunks.push(new Float64Array(CHUNK_SIZE))
    this.chunks[this.chunks.length - 1][offset] = interval
    this.length++
    this.intervalSum += interval
    if (interval > FRAME_BUDGET_MS) this.overBudget++
    this.sums.submit += counters.submit
    this.sums.calls += counters.calls
    this.sums.triangles += counters.triangles
    this.sums.geometries += counters.geometries
    this.sums.textures += counters.textures
  }

  summarize() {
    if (!this.length) throw new Error('フレームの計測値がありません')
    const intervals = new Float64Array(this.length)
    for (let i = 0; i < this.chunks.length; i++) {
      const start = i * CHUNK_SIZE
      intervals.set(this.chunks[i].subarray(0, Math.min(CHUNK_SIZE, this.length - start)), start)
    }
    intervals.sort()
    const percentile = (fraction: number) => intervals[Math.ceil(this.length * fraction) - 1]
    const mean = this.intervalSum / this.length
    return {
      frames: this.length, frameMeanMs: mean, frameP95Ms: percentile(0.95),
      frameP99Ms: percentile(0.99), frameMaxMs: percentile(1),
      overBudgetFraction: this.overBudget / this.length, fpsFromMean: 1000 / mean,
      renderSubmitMeanMs: this.sums.submit / this.length, drawCalls: this.sums.calls / this.length,
      triangles: this.sums.triangles / this.length, geometries: this.sums.geometries / this.length,
      textures: this.sums.textures / this.length,
    }
  }
}
