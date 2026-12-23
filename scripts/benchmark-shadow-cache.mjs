import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const root = new URL('../', import.meta.url).pathname
const revision = process.argv[2]
const path = 'nihondaira-world/src/sunShadowCache.ts'
const sources = revision ? [
  ['比較元', execFileSync('git', ['show', `${revision}:${path}`], { cwd: root, encoding: 'utf8' })],
  ['現行', await readFile(new URL('../' + path, import.meta.url), 'utf8')],
] : [['現行', await readFile(new URL('../' + path, import.meta.url), 'utf8')]]

for (const [label, source] of sources) {
  const bundle = await build({ stdin: {
    contents: source + '\nexport { Scene, DirectionalLight, Mesh, BoxGeometry, MeshBasicMaterial } from "three"',
    resolveDir: root + 'nihondaira-world/src', loader: 'ts',
  }, bundle: true, format: 'esm', platform: 'node', write: false })
  const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
  const scene = new d.Scene(), light = new d.DirectionalLight()
  const geometry = new d.BoxGeometry(), material = new d.MeshBasicMaterial()
  scene.add(light, light.target)
  for (let i = 0; i < 1500; i++) {
    const mesh = new d.Mesh(geometry, material)
    mesh.castShadow = true; mesh.position.x = i; scene.add(mesh)
  }
  scene.updateMatrixWorld(true)
  const times = []
  for (let run = 0; run < 6; run++) {
    const update = d.createSunShadowCache(1e9)
    update(scene, light, 0)
    const start = performance.now()
    for (let frame = 1; frame <= 150; frame++) {
      if (update(scene, light, frame)) throw Error('静止時に影が更新されました')
    }
    if (run) times.push((performance.now() - start) / 150)
  }
  times.sort((a, b) => a - b)
  console.log(`${label} 影1,500物体 / CPU中央値 ${times[2].toFixed(3)}ms/回`)
}
