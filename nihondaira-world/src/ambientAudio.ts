// 外部音源を使わず、風と短い鳥の声を合成する。
export interface AmbientBirdSite { x: number; y: number; z: number; seed: number }
export interface AmbientListener {
  x: number; y: number; z: number
  forwardX: number; forwardZ: number
  tunnel: number
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const smooth = (v: number) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t) }
export const ambientRandom = (seed: number) => {
  let value = seed >>> 0
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return value / 4294967296
  }
}

export const getAmbientBirdMix = (site: AmbientBirdSite, listener: AmbientListener) => {
  const dx = site.x - listener.x, dz = site.z - listener.z
  const distance = Math.hypot(dx, site.y - listener.y, dz)
  const horizontal = Math.hypot(dx, dz) || 1
  const gain = 0.035 * (1 - smooth((distance - 8) / 37)) * (1 - clamp(listener.tunnel, 0, 1))
  const pan = clamp((-dx * listener.forwardZ + dz * listener.forwardX) / horizontal, -1, 1) * 0.8
  return { distance, gain, pan }
}

export const getAmbientTunnelAmount = (station: number, distance: number, heightAboveRoad: number,
  from: number, to: number) =>
  smooth((station - from) / 8) * smooth((to - station) / 8)
  * (1 - smooth((distance - 4) / 4)) * (1 - smooth((Math.abs(heightAboveRoad - 1.7) - 3) / 5))

export const createWindBuffer = (context: BaseAudioContext) => {
  const buffer = context.createBuffer(1, Math.round(context.sampleRate * 5), context.sampleRate)
  const samples = buffer.getChannelData(0), random = ambientRandom(19321)
  for (let i = 0; i < samples.length; i++) samples[i] = (random() * 2 - 1) * 0.6
  return buffer
}

// 音の終了時に個別ノードを解放する。戻り値で再生中の声も停止できる。
export const scheduleAmbientBird = (context: BaseAudioContext, destination: AudioNode,
  at: number, seed: number, volume: number, pan: number) => {
  const random = ambientRandom(seed)
  const panner = context.createStereoPanner()
  panner.pan.setValueAtTime(clamp(pan, -1, 1), at)
  panner.connect(destination)
  const voices: { oscillator: OscillatorNode; gain: GainNode }[] = []
  let remaining = 2 + Math.floor(random() * 3)
  const count = remaining
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    for (const { oscillator, gain } of voices) {
      oscillator.onended = null
      try { oscillator.stop() } catch { /* 終了済み */ }
      oscillator.disconnect(); gain.disconnect()
    }
    panner.disconnect()
  }
  let time = at
  for (let i = 0; i < count; i++) {
    const duration = 0.09 + random() * 0.07
    const frequency = 1700 + random() * 850 + i * 90
    const oscillator = context.createOscillator(), gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(frequency, time)
    oscillator.frequency.exponentialRampToValueAtTime(frequency * (1.12 + random() * 0.12), time + duration * 0.55)
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.94, time + duration)
    gain.gain.setValueAtTime(0.00001, time)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.00001, clamp(volume, 0, 0.035)), time + duration * 0.3)
    gain.gain.exponentialRampToValueAtTime(0.00001, time + duration)
    oscillator.connect(gain).connect(panner)
    voices.push({ oscillator, gain })
    oscillator.onended = () => { if (--remaining === 0) dispose() }
    oscillator.start(time); oscillator.stop(time + duration + 0.01)
    time += duration + 0.045 + random() * 0.07
  }
  return dispose
}

export const createAmbientAudio = (context: BaseAudioContext, destination: AudioNode, sites: readonly AmbientBirdSite[]) => {
  const source = context.createBufferSource(), low = context.createBiquadFilter(), high = context.createBiquadFilter()
  const lowGain = context.createGain(), highGain = context.createGain()
  source.buffer = createWindBuffer(context); source.loop = true
  low.type = 'lowpass'; high.type = 'bandpass'
  low.frequency.value = 850; high.frequency.value = 1700; high.Q.value = 0.65
  lowGain.gain.value = 0.16; highGain.gain.value = 0.035
  source.connect(low).connect(lowGain).connect(destination)
  source.connect(high).connect(highGain).connect(destination)
  source.start()
  const random = ambientRandom(85021)
  let nextCall = context.currentTime + 2 + random() * 4
  let stopCall: (() => void) | undefined
  let disposed = false
  const update = (listener: AmbientListener) => {
    if (disposed) return
    const now = context.currentTime, tunnel = clamp(listener.tunnel, 0, 1)
    const gust = 0.82 + 0.12 * Math.sin(now * 0.43) + 0.06 * Math.sin(now * 0.91)
    low.frequency.setTargetAtTime(850 - 590 * tunnel, now, 0.35)
    lowGain.gain.setTargetAtTime(0.16 * gust * (1 - 0.72 * tunnel), now, 0.35)
    highGain.gain.setTargetAtTime(0.035 * gust * (1 - tunnel), now, 0.35)
    if (now < nextCall) return
    nextCall = now + 7 + random() * 12
    const nearby = sites.map(site => ({ site, ...getAmbientBirdMix(site, listener) }))
      .filter(s => s.gain > 0.002).sort((a, b) => a.distance - b.distance).slice(0, 3)
    if (!nearby.length) return
    const bird = nearby[Math.floor(random() * nearby.length)]
    stopCall?.()
    stopCall = scheduleAmbientBird(context, destination, now + 0.02, bird.site.seed + Math.floor(random() * 65536), bird.gain, bird.pan)
  }
  const dispose = () => {
    if (disposed) return
    disposed = true
    stopCall?.()
    source.stop(); source.disconnect(); low.disconnect(); high.disconnect(); lowGain.disconnect(); highGain.disconnect()
  }
  return { update, dispose }
}
