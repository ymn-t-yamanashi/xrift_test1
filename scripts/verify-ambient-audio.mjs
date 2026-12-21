import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './ambientAudio'; export * from './ambientHabitat';
    export { ROAD_RENDER_POINTS } from './roadGeometry'; export * from './vegetationMap';
    export { getForestLandUseCoverage } from './landUseTint'; export { TUNNEL } from './route'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

class Param {
  value = 0
  events = []
  setValueAtTime(...v) { this.events.push(['set', ...v]) }
  exponentialRampToValueAtTime(...v) { this.events.push(['ramp', ...v]) }
  setTargetAtTime(...v) { this.events.push(['target', ...v]) }
}
class Node {
  gain = new Param()
  frequency = new Param()
  pan = new Param()
  Q = new Param()
  connections = []
  stops = []
  connect(node) { this.connections.push(node); return node }
  disconnect() { this.disconnected = true }
  start(...args) { this.started = args }
  stop(...args) { this.stops.push(args) }
}
class Context {
  currentTime = 0
  sampleRate = 8000
  nodes = []
  node(kind) { const n = new Node(); n.kind = kind; this.nodes.push(n); return n }
  createBuffer(channels, length) {
    const data = new Float32Array(length)
    return { getChannelData: () => data }
  }
  createBufferSource() { return this.node('source') }
  createBiquadFilter() { return this.node('filter') }
  createGain() { return this.node('gain') }
  createStereoPanner() { return this.node('panner') }
  createOscillator() { return this.node('oscillator') }
}
const context = new Context(), destination = new Node()
const wind = d.createWindBuffer(context).getChannelData(0)
assert.deepEqual(wind, d.createWindBuffer(context).getChannelData(0))
assert.ok(wind.every(v => Math.abs(v) <= 0.6) && wind.some(v => Math.abs(v) > 0.5))
const listener = { x: 0, y: 0, z: 0, forwardX: 0, forwardZ: -1, tunnel: 0 }
const site = { x: 4, y: 2, z: 0, seed: 123 }
assert.ok(d.getAmbientBirdMix(site, listener).pan > 0)
assert.ok(d.getAmbientBirdMix({ ...site, x: -4 }, listener).pan < 0)
assert.equal(d.getAmbientBirdMix({ ...site, x: 50 }, listener).gain, 0)
assert.equal(d.getAmbientBirdMix(site, { ...listener, tunnel: 1 }).gain, 0)
const tunnel = (s, dist, height) => d.getAmbientTunnelAmount(s, dist, height, d.TUNNEL.fromMeters, d.TUNNEL.toMeters)
assert.equal(tunnel(d.TUNNEL.fromMeters, 0, 1.7), 0)
assert.equal(tunnel(d.TUNNEL.centerMeters, 0, 1.7), 1)
assert.equal(tunnel(d.TUNNEL.centerMeters, 10, 1.7), 0)
assert.equal(tunnel(d.TUNNEL.centerMeters, 0, 20), 0)
const audio = d.createAmbientAudio(context, destination, [site])
assert.equal(context.nodes.filter(n => n.kind === 'source').length, 1)
audio.update(listener)
assert.equal(context.nodes.filter(n => n.kind === 'oscillator').length, 0)
context.currentTime = 10
audio.update(listener)
const voices = context.nodes.filter(n => n.kind === 'oscillator')
assert.ok(voices.length >= 2 && voices.length <= 4)
assert.ok(voices.every(n => n.started && n.stops.length && n.frequency.events.length === 3))
assert.ok(context.nodes.find(n => n.kind === 'panner').pan.events[0][1] > 0)
context.currentTime = 30
audio.update({ ...listener, tunnel: 1 })
assert.equal(context.nodes.filter(n => n.kind === 'oscillator').length, voices.length)
audio.dispose(); audio.dispose()
assert.ok(context.nodes.every(n => n.disconnected))
const habitat = d.createAmbientHabitat(d.ROAD_RENDER_POINTS)
assert.ok(habitat.sites.length > 30 && habitat.sites.length < 150)
for (const site of habitat.sites) {
  assert.ok(d.isMappedForest(d.getVegetationKind(site.x, site.z, 0)) || d.getForestLandUseCoverage(site.x, site.z) >= 0.75)
  assert.ok([site.x, site.y, site.z].every(Number.isFinite))
}
console.log(`環境音検証成功: 森林の発音候補 ${habitat.sites.length}地点 / 風・定位・隧道減衰・音声ノード解放`)
