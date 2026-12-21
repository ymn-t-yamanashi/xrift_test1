import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ stdin: {
  contents: `export * from './skyAtmosphere'; export { SUN_OFFSET } from './sunShadow';
    export { placeSkyboxForCamera } from './skyboxPlacement'; export { Vector3, Group, PerspectiveCamera } from 'three'`,
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, format: 'esm', platform: 'node', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const distance = (a, b) => Math.max(...['r', 'g', 'b', 'cloud'].map(k => Math.abs(a[k] - b[k])))
const sample = (...v) => d.sampleSkyAtmosphere(...v)
assert.ok(Math.abs(Math.hypot(...d.SKY_SUN_DIRECTION) - 1) < 1e-10)
assert.ok(d.SKY_SUN_DIRECTION.every((v, i) => Math.abs(v - d.SUN_OFFSET[i] / Math.hypot(...d.SUN_OFFSET)) < 1e-10))
for (const v of [0.1, 0.3, 0.5, 0.7, 0.9]) {
  assert.ok(distance(sample(...d.getSkyDirection(0, v)), sample(...d.getSkyDirection(1, v))) < 1e-8, '空の継ぎ目')
  assert.ok(distance(sample(...d.getSkyDirection(0.00000001, v)), sample(...d.getSkyDirection(0.99999999, v))) < 0.001)
}
let clouds = 0, clear = 0, low = 0
for (let i = 0; i < 2000; i++) {
  const angle = i * 2.399963229728653, y = 0.08 + (i / 2000) * 0.72
  const radius = Math.sqrt(1 - y * y), c = sample(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
  assert.ok([c.r, c.g, c.b].every(v => v >= 0 && v <= 255) && c.cloud >= 0 && c.cloud <= 1)
  if (c.cloud > 0.15) clouds++
  if (c.cloud < 0.02) clear++
  if (y < 0.12) low = Math.max(low, c.cloud)
}
assert.ok(clouds > 100 && clear > 100 && low < 0.1, `雲分布 ${clouds}/${clear}/${low}`)
assert.equal(sample(1, -1, 0).cloud, 0)
const parent = new d.Group(), sky = new d.Group(), sun = new d.Group(), camera = new d.PerspectiveCamera(60, 1, 0.1, 4000)
parent.position.set(100, 10, -200); parent.add(sky); sky.add(sun); sun.position.set(0, 0, 2970)
for (const [x, y, z, far] of [[0, 1, 0, 4000], [2400, 220, 1800, 4000], [-8000, 400, 9000, 1000]]) {
  camera.position.set(x, y, z); camera.far = far
  d.placeSkyboxForCamera(sky, camera, 3000, new d.Vector3())
  assert.ok(sky.getWorldPosition(new d.Vector3()).distanceTo(camera.position) < 1e-8)
  assert.ok(3000 * sky.scale.x < far, '空が遠クリップ面を越えています')
  const sunOffset = sun.getWorldPosition(new d.Vector3()).sub(camera.position)
  assert.ok(Math.abs(sunOffset.length() / (3000 * sky.scale.x) - 0.99) < 1e-8)
}
const start = performance.now(), pixels = d.createSkyPixels()
assert.equal(pixels.length, 1024 * 512 * 4)
for (let i = 3; i < pixels.length; i += 4) assert.equal(pixels[i], 255)
console.log(`空の検証成功: 雲あり${clouds}点・晴天${clear}点 / 生成${Math.round(performance.now() - start)}ms`)
